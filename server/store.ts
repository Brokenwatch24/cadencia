// Fuente de verdad de los proyectos: los mantiene en memoria, guarda en disco,
// lleva el historial de deshacer y avisa a los clientes conectados.
import fs from 'node:fs';
import path from 'node:path';
import { applyOp, newProject, projectDuration, SILENT_OPS, uid, type Op, type OpContext } from '../shared/ops';
import type { Aspect, ClaudeState, HistoryEntry, HistoryState, Project, ProjectSummary, ServerEvent } from '../shared/types';
import { forgetParent, PROJECTS_DIR, projectDir, setParent } from './config';

type Listener = (e: ServerEvent) => void;

/** Parte del proyecto que entra en el historial (los medios no se deshacen). */
type Snapshot = Pick<Project, 'name' | 'aspect' | 'tracks' | 'clips' | 'markers' | 'styleId' | 'multicam'>;

interface Loaded {
  project: Project;
  snapshots: string[];
  entries: HistoryEntry[];
  index: number;
  claude: ClaudeState;
  saveTimer?: NodeJS.Timeout;
}

const MAX_HISTORY = 300;

const snap = (p: Project): string =>
  JSON.stringify({ name: p.name, aspect: p.aspect, tracks: p.tracks, clips: p.clips, markers: p.markers, styleId: p.styleId, multicam: p.multicam } satisfies Snapshot);

interface SavedHistory {
  snapshots: string[];
  entries: HistoryEntry[];
  index: number;
}

/** Lee el historial guardado si corresponde exactamente al proyecto en disco. */
function readHistory(id: string, p: Project): SavedHistory | null {
  try {
    const h: SavedHistory = JSON.parse(fs.readFileSync(path.join(projectDir(id), 'history.json'), 'utf8'));
    if (!Array.isArray(h.snapshots) || h.snapshots.length !== h.entries.length) return null;
    if (h.snapshots[h.index] !== snap(p)) return null;
    return h;
  } catch {
    return null;
  }
}

class Store {
  private loaded = new Map<string, Loaded>();
  private listeners = new Map<string, Set<Listener>>();
  private entrySeq = 1;

  list(): ProjectSummary[] {
    const out: ProjectSummary[] = [];
    for (const id of fs.readdirSync(PROJECTS_DIR)) {
      const file = path.join(PROJECTS_DIR, id, 'project.json');
      if (!fs.existsSync(file)) continue;
      try {
        const p: Project = this.loaded.get(id)?.project ?? JSON.parse(fs.readFileSync(file, 'utf8'));
        if (p.variantOf) continue;
        const firstVideo = p.media.find((m) => m.thumbs);
        out.push({
          id: p.id,
          name: p.name,
          aspect: p.aspect,
          duration: projectDuration(p) / p.fps,
          clips: p.clips.length,
          updatedAt: p.updatedAt,
          thumb: firstVideo?.thumbs ? `${firstVideo.thumbs.url}/001.jpg` : undefined,
          series: p.series,
        });
      } catch {
        /* proyecto dañado: se ignora en la lista */
      }
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  create(name: string, aspect: Aspect) {
    const p = newProject(name, aspect);
    fs.mkdirSync(projectDir(p.id), { recursive: true });
    this.register(p, emptyClaude());
    this.saveNow(p.id);
    return p;
  }

  remove(id: string) {
    this.loaded.delete(id);
    forgetParent(id);
    fs.rmSync(projectDir(id), { recursive: true, force: true });
  }

  /** Copia de trabajo del proyecto (para las opciones de Claude). Usa las carpetas de medios del original (ver dataId). */
  fork(id: string): Project {
    const src = this.get(id).project;
    const p: Project = { ...structuredClone(src), id: uid(10), variantOf: id, updatedAt: Date.now() };
    fs.mkdirSync(projectDir(p.id), { recursive: true });
    this.register(p, emptyClaude());
    this.saveNow(p.id);
    return p;
  }

  /** ¿Está cargado o guardado este proyecto? */
  exists(id: string) {
    return this.loaded.has(id) || fs.existsSync(path.join(projectDir(id), 'project.json'));
  }

  get(id: string): Loaded {
    let l = this.loaded.get(id);
    if (l) return l;
    const file = path.join(projectDir(id), 'project.json');
    if (!fs.existsSync(file)) throw new Error('Proyecto no encontrado');
    const p: Project = JSON.parse(fs.readFileSync(file, 'utf8'));
    // el estilo incluido «Vivo» se llamaba antes con otro id
    if (p.styleId === 'platia-vivo') p.styleId = 'vivo';
    // medios que quedaron a medio procesar cuando se cerró la app
    for (const m of p.media) if (m.status === 'processing') m.status = 'error', (m.error = 'Procesamiento interrumpido');
    const claudeFile = path.join(projectDir(id), 'claude.json');
    const claude: ClaudeState = fs.existsSync(claudeFile) ? JSON.parse(fs.readFileSync(claudeFile, 'utf8')) : emptyClaude();
    for (const r of claude.runs) if (r.status === 'running') r.status = 'stopped';
    return this.register(p, claude, readHistory(id, p));
  }

  private register(p: Project, claude: ClaudeState, hist?: SavedHistory | null) {
    if (p.variantOf) setParent(p.id, p.variantOf);
    let l: Loaded;
    if (hist) {
      // historial guardado: deshacer sobrevive a reinicios del servidor
      for (const e of hist.entries) this.entrySeq = Math.max(this.entrySeq, e.id + 1);
      l = { project: p, snapshots: hist.snapshots, entries: hist.entries, index: hist.index, claude };
    } else {
      l = {
        project: p,
        snapshots: [snap(p)],
        entries: [{ id: this.entrySeq++, label: 'Abrir proyecto', author: 'user', at: Date.now() }],
        index: 0,
        claude,
      };
    }
    this.loaded.set(p.id, l);
    return l;
  }

  history(id: string): HistoryState {
    const l = this.get(id);
    return { entries: l.entries, index: l.index };
  }

  /** Aplica una o varias operaciones como un solo paso del historial. */
  apply(id: string, ops: Op[], ctx: OpContext, label?: string) {
    const l = this.get(id);
    const draft: Project = structuredClone(l.project);
    const labels: string[] = [];
    for (const o of ops) labels.push(applyOp(draft, o, ctx));
    draft.updatedAt = Date.now();
    l.project = draft;
    if (!ops.every((o) => SILENT_OPS.has(o.op))) {
      // si se había deshecho algo, la rama futura se descarta
      l.snapshots = l.snapshots.slice(0, l.index + 1);
      l.entries = l.entries.slice(0, l.index + 1);
      l.snapshots.push(snap(draft));
      l.entries.push({
        id: this.entrySeq++,
        label: label ?? (labels.length === 1 ? labels[0] : `${labels[0]} (+${labels.length - 1})`),
        author: ctx.author,
        runId: ctx.runId,
        at: Date.now(),
      });
      if (l.snapshots.length > MAX_HISTORY) {
        l.snapshots.shift();
        l.entries.shift();
      }
      l.index = l.snapshots.length - 1;
    }
    this.changed(id);
    return { project: draft, labels };
  }

  private restore(l: Loaded, i: number) {
    const s: Snapshot = JSON.parse(l.snapshots[i]);
    l.project = { ...l.project, ...s, updatedAt: Date.now() };
    // los campos opcionales ausentes en la instantánea (JSON omite undefined) también se restauran
    if (s.styleId === undefined) delete l.project.styleId;
    if (s.multicam === undefined) delete l.project.multicam;
    l.index = i;
  }

  undo(id: string) {
    const l = this.get(id);
    if (l.index > 0) this.restore(l, l.index - 1);
    this.changed(id);
  }

  redo(id: string) {
    const l = this.get(id);
    if (l.index < l.snapshots.length - 1) this.restore(l, l.index + 1);
    this.changed(id);
  }

  jump(id: string, entryId: number) {
    const l = this.get(id);
    const i = l.entries.findIndex((e) => e.id === entryId);
    if (i >= 0) this.restore(l, i);
    this.changed(id);
  }

  /** Vuelve al estado de una entrada anterior, pero como un paso nuevo (se puede rehacer). */
  revertTo(id: string, entryId: number, label: string) {
    const l = this.get(id);
    const i = l.entries.findIndex((e) => e.id === entryId);
    if (i < 0) throw new Error('Ese punto del historial ya no existe');
    const s: Snapshot = JSON.parse(l.snapshots[i]);
    l.project = { ...l.project, ...s, updatedAt: Date.now() };
    // los campos opcionales ausentes en la instantánea (JSON omite undefined) también se restauran
    if (s.styleId === undefined) delete l.project.styleId;
    if (s.multicam === undefined) delete l.project.multicam;
    l.snapshots = l.snapshots.slice(0, l.index + 1);
    l.entries = l.entries.slice(0, l.index + 1);
    l.snapshots.push(snap(l.project));
    l.entries.push({ id: this.entrySeq++, label, author: 'user', at: Date.now() });
    l.index = l.snapshots.length - 1;
    this.changed(id);
  }

  currentEntryId(id: string) {
    const l = this.get(id);
    return l.entries[l.index].id;
  }

  // ---- Claude ----
  claude(id: string) {
    return this.get(id).claude;
  }

  claudeChanged(id: string) {
    const l = this.get(id);
    this.emit(id, { type: 'claude', claude: l.claude });
    fs.writeFileSync(path.join(projectDir(id), 'claude.json'), JSON.stringify(l.claude));
  }

  // ---- Suscripción ----
  subscribe(id: string, fn: Listener) {
    if (!this.listeners.has(id)) this.listeners.set(id, new Set());
    this.listeners.get(id)!.add(fn);
    return () => this.listeners.get(id)?.delete(fn);
  }

  emit(id: string, e: ServerEvent) {
    for (const fn of this.listeners.get(id) ?? []) fn(e);
  }

  toast(id: string, level: 'info' | 'error', text: string) {
    this.emit(id, { type: 'toast', level, text });
  }

  private changed(id: string) {
    const l = this.get(id);
    this.emit(id, { type: 'project', project: l.project, history: { entries: l.entries, index: l.index } });
    clearTimeout(l.saveTimer);
    l.saveTimer = setTimeout(() => {
      l.saveTimer = undefined;
      this.saveNow(id);
    }, 400);
  }

  /** Guarda ya todo lo pendiente (al cerrar o reiniciar el servidor). */
  flushAll() {
    for (const [id, l] of this.loaded) {
      if (!l.saveTimer) continue;
      clearTimeout(l.saveTimer);
      l.saveTimer = undefined;
      this.saveNow(id);
    }
  }

  private saveNow(id: string) {
    const l = this.loaded.get(id);
    if (!l) return;
    const file = path.join(projectDir(id), 'project.json');
    fs.writeFileSync(file + '.tmp', JSON.stringify(l.project, null, 1));
    fs.renameSync(file + '.tmp', file);
    const hfile = path.join(projectDir(id), 'history.json');
    const hist: SavedHistory = { snapshots: l.snapshots, entries: l.entries, index: l.index };
    fs.writeFileSync(hfile + '.tmp', JSON.stringify(hist));
    fs.renameSync(hfile + '.tmp', hfile);
  }
}

function emptyClaude(): ClaudeState {
  return { available: true, messages: [], runs: [] };
}

export const store = new Store();
