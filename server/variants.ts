// Opciones de Claude: el mismo pedido resuelto de 2 a 4 maneras distintas, cada una en una copia del
// proyecto (comparte los medios del original). La persona las previsualiza y elige una; la elegida
// entra en el proyecto como cambios de Claude pendientes (violeta), que se aceptan o deshacen como siempre.
import fs from 'node:fs';
import path from 'node:path';
import { uid } from '../shared/ops';
import type { ClaudeRun, Project, VariantSet } from '../shared/types';
import { isRunning, registerBefore, startRun, stopRun } from './claude';
import { PROJECTS_DIR, projectDir } from './config';
import { store } from './store';

/** Enfoque de cada opción, para que no salgan cuatro versiones iguales. */
const ANGLES = [
  'la versión más fiel y directa a lo que se pide',
  'una versión más atrevida y dinámica (más ritmo, movimiento y color)',
  'una versión más sobria y elegante (menos elementos, más aire)',
  'una propuesta creativa e inesperada que siga cumpliendo el pedido',
];

const watchers = new Map<string, () => void>(); // id de la copia → dejar de escuchar

function sets(pid: string) {
  const st = store.claude(pid);
  return (st.variantSets ??= []);
}

function findSet(pid: string, setId: string) {
  const s = sets(pid).find((x) => x.id === setId);
  if (!s) throw new Error('Esas opciones ya no existen');
  return s;
}

/** Copia el estado de la ejecución de una copia a la opción correspondiente. */
function sync(pid: string, set: VariantSet, i: number) {
  const o = set.options[i];
  if (!store.exists(o.projectId)) return;
  const st = store.claude(o.projectId);
  const run = st.runs.find((r) => r.id === o.runId);
  if (!run) return;
  o.status = run.status;
  o.steps = run.steps.length;
  o.changes = run.changes;
  o.error = run.error;
  o.reply = st.messages.find((m) => m.runId === run.id && m.role === 'assistant')?.text ?? '';
  if (set.status === 'running' && set.options.every((x) => x.status !== 'running')) set.status = 'ready';
  store.claudeChanged(pid);
}

export async function startVariants(pid: string, text: string, range: { start: number; end: number } | undefined, n: number, extra?: string) {
  n = Math.max(2, Math.min(4, Math.round(n)));
  if (isRunning(pid)) throw new Error('Claude ya está trabajando en este proyecto');
  if (sets(pid).some((s) => s.status === 'running')) throw new Error('Ya hay opciones en preparación');
  const state = store.claude(pid);
  const set: VariantSet = { id: uid(), text, range, status: 'running', baseEntry: store.currentEntryId(pid), options: [], createdAt: Date.now() };
  sets(pid).push(set);
  state.messages.push({ id: uid(), role: 'user', text, range, at: Date.now() });
  state.messages.push({ id: uid(), role: 'assistant', text: '', variantSetId: set.id, at: Date.now() });
  store.claudeChanged(pid);

  for (let k = 0; k < n; k++) {
    const copy = store.fork(pid);
    const angle = ANGLES[k];
    try {
      const run = await startRun(copy.id, text, range, {
        forkFrom: { sessionId: state.sessionId, cwd: projectDir(pid) },
        prefix:
          (extra ? `${extra}\n\n` : '') +
          `Estás preparando la opción ${k + 1} de ${n} de este pedido. Haz ${angle}. La persona verá las ${n} opciones y elegirá una, así que esta tiene que notarse distinta de las demás.`,
      });
      set.options.push({ projectId: copy.id, runId: run.id, angle, status: 'running', reply: '', steps: 0, changes: 0 });
      const i = set.options.length - 1;
      watchers.set(
        copy.id,
        store.subscribe(copy.id, (e) => {
          if (e.type === 'claude') sync(pid, set, i);
        }),
      );
    } catch (e) {
      store.remove(copy.id);
      set.options.push({ projectId: '', runId: '', angle, status: 'error', reply: '', steps: 0, changes: 0, error: e instanceof Error ? e.message : String(e) });
    }
  }
  if (set.options.every((x) => x.status !== 'running')) set.status = 'ready';
  store.claudeChanged(pid);
  return set;
}

/** Borra las copias de trabajo de un grupo de opciones (parando a Claude si sigue). */
function cleanup(set: VariantSet) {
  for (const o of set.options) {
    if (!o.projectId) continue;
    watchers.get(o.projectId)?.();
    watchers.delete(o.projectId);
    if (isRunning(o.projectId)) stopRun(o.projectId);
    if (store.exists(o.projectId)) store.remove(o.projectId);
  }
}

export function discardVariants(pid: string, setId: string) {
  const set = findSet(pid, setId);
  cleanup(set);
  if (set.status === 'running' || set.status === 'ready') set.status = 'discarded';
  store.claudeChanged(pid);
}

/** Lleva la opción elegida al proyecto como cambios pendientes de Claude. */
export function pickVariant(pid: string, setId: string, index: number) {
  if (isRunning(pid)) throw new Error('Espera a que Claude termine');
  const set = findSet(pid, setId);
  const o = set.options[index];
  if (!o?.projectId || !store.exists(o.projectId)) throw new Error('Esa opción ya no existe');
  if (o.status === 'running') throw new Error('Esa opción todavía se está preparando');
  const copy: Project = store.get(o.projectId).project;
  const copyRun = store.claude(o.projectId).runs.find((r) => r.id === o.runId);

  const state = store.claude(pid);
  const run: ClaudeRun = {
    id: uid(),
    status: 'done',
    steps: copyRun?.steps ?? [],
    changes: 0,
    startedAt: copyRun?.startedAt ?? Date.now(),
    endedAt: Date.now(),
  };
  state.runs.push(run);
  registerBefore(run.id, store.currentEntryId(pid));

  // los clips que tocó Claude en la copia quedan pendientes de esta ejecución
  const clips = copy.clips.map((c) => (c.pendingRun === o.runId ? { ...c, pendingRun: run.id } : c));
  const parent = store.get(pid).project;
  const newMedia = copy.media.filter((m) => !parent.media.some((x) => x.id === m.id));
  store.apply(
    pid,
    [{ op: 'adoptVariant', tracks: copy.tracks, clips, markers: copy.markers, styleId: copy.styleId ?? null, multicam: copy.multicam ?? null, aspect: copy.aspect, media: newMedia }],
    { author: 'claude', runId: run.id },
    `Opción ${index + 1} de Claude`,
  );
  run.changes = 1;
  state.messages.push({ id: uid(), role: 'assistant', text: o.reply || 'Listo.', runId: run.id, at: Date.now() });
  set.status = 'picked';
  set.picked = index;
  set.runId = run.id;
  cleanup(set);
  store.claudeChanged(pid);
}

/**
 * Al arrancar: Claude ya no trabaja en ninguna copia. Las opciones terminadas se conservan para elegir;
 * las que se quedaron a medias se descartan (y sus copias se borran).
 */
export function cleanupStaleVariants() {
  const keep = new Set<string>();
  const parents = new Set<string>();
  for (const id of fs.readdirSync(PROJECTS_DIR)) {
    try {
      const p: Project = JSON.parse(fs.readFileSync(path.join(PROJECTS_DIR, id, 'project.json'), 'utf8'));
      if (p.variantOf) parents.add(p.variantOf);
    } catch {
      /* carpeta sin proyecto o dañada */
    }
  }
  for (const pid of parents) {
    const claudeFile = path.join(PROJECTS_DIR, pid, 'claude.json');
    if (!fs.existsSync(claudeFile)) continue;
    try {
      const st = JSON.parse(fs.readFileSync(claudeFile, 'utf8'));
      for (const s of (st.variantSets ?? []) as VariantSet[]) {
        if (s.status !== 'running' && s.status !== 'ready') continue;
        for (const o of s.options) {
          if (o.status === 'running') o.status = 'stopped';
          if (o.status === 'done' && o.projectId) keep.add(o.projectId);
        }
        s.status = s.options.some((o) => o.status === 'done' && keep.has(o.projectId)) ? 'ready' : 'discarded';
      }
      fs.writeFileSync(claudeFile, JSON.stringify(st));
    } catch {
      /* historial de Claude dañado */
    }
  }
  for (const id of fs.readdirSync(PROJECTS_DIR)) {
    try {
      const p: Project = JSON.parse(fs.readFileSync(path.join(PROJECTS_DIR, id, 'project.json'), 'utf8'));
      if (p.variantOf && !keep.has(id)) fs.rmSync(path.join(PROJECTS_DIR, id), { recursive: true, force: true });
    } catch {
      /* carpeta sin proyecto o dañada */
    }
  }
}
