// 3D con Blender: busca Blender en el PC, renderiza modelos, títulos 3D, escenas escritas por Claude o un .blend
// en segundo plano (sin abrir la ventana de Blender), convierte los fotogramas en video con transparencia
// y lo coloca en el timeline como cualquier otro clip.
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { BG_TRACK, clipEnd, uid } from '../shared/ops';
import { ASPECTS, type MediaItem, type Project, type Render3DJob, type Render3DMode } from '../shared/types';
import { dataDir, ROOT } from './config';
import { hasNvenc, importFiles, run } from './media';
import { getSettings } from './settings';
import { store } from './store';

const pexec = promisify(execFile);
const HARNESS = path.join(ROOT, 'server', 'blender_harness.py');

export const MODEL_EXT = ['.glb', '.gltf', '.obj', '.fbx', '.stl', '.ply', '.usd', '.usda', '.usdc', '.usdz', '.blend'];

// ---------------------------------------------------------------- dónde está Blender

interface Found {
  path: string;
  source: 'ajustes' | 'entorno' | 'path' | 'instalado' | 'steam';
}
let found: Found | null | undefined;
let version: string | undefined;
let versionCheck: Promise<void> | undefined;

function steamLibraries(): string[] {
  const roots = new Set<string>();
  const pf86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
  roots.add(path.join(pf86, 'Steam'));
  const out: string[] = [];
  for (const r of roots) {
    out.push(r);
    try {
      const vdf = fs.readFileSync(path.join(r, 'steamapps', 'libraryfolders.vdf'), 'utf8');
      for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) out.push(m[1].replace(/\\\\/g, '\\'));
    } catch {
      /* sin Steam */
    }
  }
  return [...new Set(out)];
}

function candidates(): Found[] {
  const list: Found[] = [];
  const s = getSettings().blenderPath;
  if (s) list.push({ path: s, source: 'ajustes' });
  if (process.env.CADENCIA_BLENDER) list.push({ path: process.env.CADENCIA_BLENDER, source: 'entorno' });
  if (process.platform === 'win32') {
    for (const base of [process.env.ProgramFiles ?? 'C:\\Program Files', process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)']) {
      const dir = path.join(base, 'Blender Foundation');
      try {
        // la versión más nueva primero
        for (const d of fs.readdirSync(dir).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))) list.push({ path: path.join(dir, d, 'blender.exe'), source: 'instalado' });
      } catch {
        /* no instalado ahí */
      }
    }
    for (const lib of steamLibraries()) list.push({ path: path.join(lib, 'steamapps', 'common', 'Blender', 'blender.exe'), source: 'steam' });
    if (process.env.LOCALAPPDATA) list.push({ path: path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'blender.exe'), source: 'instalado' });
  } else if (process.platform === 'darwin') {
    list.push({ path: '/Applications/Blender.app/Contents/MacOS/Blender', source: 'instalado' });
  } else {
    for (const p of ['/usr/bin/blender', '/usr/local/bin/blender', '/snap/bin/blender']) list.push({ path: p, source: 'instalado' });
  }
  return list;
}

async function onPath(): Promise<string | null> {
  try {
    const { stdout } = await pexec(process.platform === 'win32' ? 'where' : 'which', ['blender'], { windowsHide: true, timeout: 5000 });
    return stdout.split(/\r?\n/).map((x) => x.trim()).find(Boolean) ?? null;
  } catch {
    return null;
  }
}

export async function findBlender(refresh = false): Promise<Found | null> {
  if (found !== undefined && !refresh) return found;
  found = null;
  version = undefined;
  versionCheck = undefined;
  const list = candidates();
  const p = await onPath();
  if (p) list.splice(getSettings().blenderPath ? 1 : 0, 0, { path: p, source: 'path' });
  found = list.find((c) => fs.existsSync(c.path)) ?? null;
  return found;
}

/** La versión se pide en segundo plano: Blender puede tardar en arrancar la primera vez (sobre todo desde un disco lento). */
function checkVersion() {
  if (!found || version || versionCheck) return;
  const bin = found.path;
  versionCheck = pexec(bin, ['-b', '--factory-startup', '--version'], { windowsHide: true, timeout: 15 * 60_000 })
    .then(({ stdout }) => {
      if (found?.path === bin) version = /Blender\s+([\d.]+)/.exec(stdout)?.[1];
    })
    .catch(() => undefined)
    .finally(() => (versionCheck = undefined));
}

export async function blenderStatus(refresh = false) {
  const f = await findBlender(refresh);
  checkVersion();
  return { found: !!f, path: f?.path, source: f?.source, version, checking: !!versionCheck };
}

// ---------------------------------------------------------------- trabajos

export interface Render3DRequest {
  mode: Render3DMode;
  /** modelo 3D (mode=model) o archivo .blend (mode=blend) */
  path?: string;
  /** texto (mode=title) */
  text?: string;
  /** código bpy (mode=script) */
  code?: string;
  label?: string;
  seconds?: number;
  /** fotograma del timeline donde se coloca; sin `at` solo se añade a Medios */
  at?: number;
  transparent?: boolean;
  background?: string;
  engine?: 'eevee' | 'cycles';
  quality?: 'draft' | 'final';
  samples?: number;
  intro?: 'pop' | 'spin' | 'flip' | 'rise' | 'none';
  motion?: 'turntable' | 'float' | 'swing' | 'slow' | 'none';
  lighting?: 'studio' | 'soft' | 'dramatic' | 'neon' | 'none';
  angle?: 'front' | 'three_quarter' | 'side' | 'low' | 'top';
  accent?: string;
  color?: string;
  finish?: 'gloss' | 'matte' | 'metal' | 'chrome' | 'neon';
  font?: string;
  floor?: boolean;
  reverse?: boolean;
  still?: boolean;
  look?: string;
  /** mode=blend: usar el tamaño y los fotogramas del proyecto en vez de los del archivo */
  override_size?: boolean;
  override_frames?: boolean;
}

interface Internal {
  job: Render3DJob;
  pid: string;
  req: Render3DRequest;
  author: 'user' | 'claude';
  runId?: string;
  dir: string;
  child?: ChildProcess;
  log: string[];
}

const jobs = new Map<string, Internal>();
let queue: Promise<unknown> = Promise.resolve();

export const listRenders = (pid: string): Render3DJob[] =>
  [...jobs.values()]
    .filter((j) => j.pid === pid)
    .map((j) => j.job)
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(-12);

export function getRender(pid: string, id: string) {
  const j = jobs.get(id);
  if (!j || j.pid !== pid) throw new Error('Render 3D no encontrado');
  return { ...j.job, log: j.job.status === 'error' ? j.log.slice(-40).join('\n') : undefined };
}

const emit = (pid: string) => store.emit(pid, { type: 'render3d', jobs: listRenders(pid) });

function setJob(j: Internal, patch: Partial<Render3DJob>) {
  Object.assign(j.job, patch);
  emit(j.pid);
}

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 28)
    .toLowerCase() || '3d';

/** Fuente para títulos 3D: una incluida en Cadencia (Fontsource), una del sistema o una ruta a .ttf/.otf. */
function fontFile(name?: string): string | undefined {
  if (!name) return undefined;
  if (fs.existsSync(name)) return name;
  const id = slug(name);
  for (const pkg of ['@fontsource', '@fontsource-variable']) {
    const dir = path.join(ROOT, 'node_modules', pkg, id, 'files');
    if (!fs.existsSync(dir)) continue;
    const files = fs.readdirSync(dir).filter((f) => f.includes('-latin-') && !f.includes('-ext-') && f.endsWith('.woff') && f.includes('normal'));
    const pick = ['900', '800', '700', '600', 'wght', '400'].map((w) => files.find((f) => f.includes(`-${w}-`))).find(Boolean) ?? files[0];
    if (pick) return path.join(dir, pick);
  }
  if (process.platform === 'win32') {
    const dir = path.join(process.env.WINDIR ?? 'C:\\Windows', 'Fonts');
    const key = name.toLowerCase().replace(/\s+/g, '');
    try {
      const f = fs.readdirSync(dir).find((x) => /\.(ttf|otf)$/i.test(x) && x.toLowerCase().replace(/[\s_-]+/g, '').startsWith(key));
      if (f) return path.join(dir, f);
    } catch {
      /* sin acceso */
    }
  }
  return undefined;
}

function defaultLabel(req: Render3DRequest) {
  if (req.label) return req.label.slice(0, 60);
  if (req.mode === 'title') return `3D · ${(req.text ?? '').split('\n')[0].slice(0, 40)}`;
  if (req.mode === 'model' || req.mode === 'blend') return `3D · ${path.basename(req.path ?? 'modelo')}`;
  return '3D · escena';
}

export async function startRender(pid: string, req: Render3DRequest, author: 'user' | 'claude' = 'user', runId?: string): Promise<Render3DJob> {
  const p = store.get(pid).project;
  if (!(await findBlender())) throw new Error('No encuentro Blender. Instálalo (blender.org, es gratis) o indica dónde está en Generar → 3D.');
  if (req.mode === 'model' || req.mode === 'blend') {
    if (!req.path || !fs.existsSync(req.path)) throw new Error(`No existe el archivo ${req.path ?? ''}`);
    const ext = path.extname(req.path).toLowerCase();
    if (!MODEL_EXT.includes(ext)) throw new Error(`Formato 3D no soportado (${ext}). Usa ${MODEL_EXT.join(' ')}`);
    if (req.mode === 'blend' && ext !== '.blend') throw new Error('mode=blend necesita un archivo .blend');
  }
  if (req.mode === 'title' && !req.text?.trim()) throw new Error('Escribe el texto del título 3D');
  if (req.mode === 'script' && !req.code?.trim()) throw new Error('Falta el código de la escena');

  const id = uid(8);
  const dir = path.join(dataDir(pid), 'generated', '3d', id);
  fs.mkdirSync(path.join(dir, 'frames'), { recursive: true });
  const seconds = Math.max(0.5, Math.min(60, Number(req.seconds ?? 5)));
  const frames = req.still ? 1 : Math.max(1, Math.round(seconds * p.fps));
  const job: Render3DJob = { id, label: defaultLabel(req), mode: req.mode, status: 'queued', progress: 0, frame: 0, frames, createdAt: Date.now() };
  const j: Internal = { job, pid, req, author, runId, dir, log: [] };
  jobs.set(id, j);
  emit(pid);
  queue = queue.then(() => runJob(j, p)).catch(() => undefined);
  return job;
}

export function cancelRender(pid: string, id: string) {
  const j = jobs.get(id);
  if (!j || j.pid !== pid) return;
  if (['done', 'error', 'cancelled'].includes(j.job.status)) return;
  setJob(j, { status: 'cancelled' });
  j.child?.kill();
}

/** Espera a que termine (para las herramientas de Claude). */
export function waitRender(pid: string, id: string, ms: number): Promise<Render3DJob> {
  const t0 = Date.now();
  return new Promise((resolve) => {
    const tick = () => {
      const j = jobs.get(id);
      if (!j || j.pid !== pid || ['done', 'error', 'cancelled'].includes(j.job.status) || Date.now() - t0 > ms) return resolve(j ? getRender(pid, id) : ({} as Render3DJob));
      setTimeout(tick, 500);
    };
    tick();
  });
}

function params(j: Internal, p: Project) {
  const { req, dir } = j;
  const size = ASPECTS[p.aspect];
  const transparent = req.mode === 'blend' ? req.transparent === true : req.transparent !== false;
  const base: Record<string, unknown> = {
    mode: req.mode,
    out_dir: path.join(dir, 'frames'),
    width: size.w,
    height: size.h,
    fps: p.fps,
    frames: j.job.frames,
    transparent,
    background: req.background,
    // un .blend conserva su motor salvo que se pida otro
    engine: req.engine ?? (req.mode === 'blend' ? undefined : 'eevee'),
    quality: req.quality ?? 'final',
    samples: req.samples,
    intro: req.intro ?? (req.mode === 'title' ? 'spin' : 'pop'),
    motion: req.motion ?? (req.mode === 'title' ? 'float' : 'turntable'),
    lighting: req.lighting ?? 'studio',
    angle: req.angle ?? (req.mode === 'title' ? 'front' : 'three_quarter'),
    accent: req.accent ?? '#f2766a',
    color: req.color,
    finish: req.finish ?? 'gloss',
    floor: !!req.floor,
    reverse: !!req.reverse,
    still: !!req.still,
    look: req.look ?? (req.mode === 'title' ? 'Standard' : undefined),
    blend_out: path.join(dir, 'escena.blend'),
  };
  if (req.mode === 'model') base.model_path = req.path;
  if (req.mode === 'blend') {
    base.blend_path = req.path;
    base.override_size = !!req.override_size;
    base.override_frames = !!req.override_frames;
    delete base.blend_out;
  }
  if (req.mode === 'title') {
    base.text = req.text;
    base.font_path = fontFile(req.font ?? 'Anton');
  }
  if (req.mode === 'script') {
    const code = path.join(dir, 'escena.py');
    fs.writeFileSync(code, req.code ?? '');
    base.code_path = code;
    // medios del proyecto (por nombre) por si la escena quiere usar una imagen o un video como textura
    base.assets = Object.fromEntries(p.media.map((m) => [m.name, m.path]));
  }
  return base;
}

const cancelled = (j: Internal) => j.job.status === 'cancelled';

async function runJob(j: Internal, p: Project) {
  if (cancelled(j)) return;
  const bin = (await findBlender())?.path;
  if (!bin) return setJob(j, { status: 'error', error: 'No encuentro Blender' });
  const file = path.join(j.dir, 'params.json');
  fs.writeFileSync(file, JSON.stringify(params(j, p), null, 2));
  setJob(j, { status: 'starting' });
  try {
    await renderFrames(j, bin, file);
    if (cancelled(j)) return;
    const out = await encode(j, p);
    if (cancelled(j)) return;
    setJob(j, { status: 'importing', progress: 1 });
    const placed = await place(j, out);
    setJob(j, { status: 'done', progress: 1, ...placed });
  } catch (e) {
    if (!cancelled(j)) setJob(j, { status: 'error', error: e instanceof Error ? e.message : String(e) });
  } finally {
    j.child = undefined;
  }
}

function renderFrames(j: Internal, bin: string, paramsFile: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', HARNESS, '--', paramsFile], { windowsHide: true, cwd: j.dir });
    j.child = child;
    let buf = '';
    const onData = (d: Buffer) => {
      buf += d.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        j.log.push(line);
        if (j.log.length > 400) j.log.splice(0, 100);
        const render = /\[cadencia\] RENDER .*frames=(\d+)/.exec(line);
        if (render) setJob(j, { status: 'rendering', frames: Number(render[1]) });
        const fr = /\[cadencia\] FRAME (\d+)/.exec(line);
        if (fr) {
          const done = Math.min(j.job.frames, j.job.frame + 1);
          setJob(j, { status: 'rendering', frame: done, progress: (done / Math.max(1, j.job.frames)) * 0.9 });
        }
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', reject);
    child.on('close', (code) => {
      if (j.job.status === 'cancelled') return resolve();
      if (code === 0) return resolve();
      // el error de Python (Traceback) es lo más útil para Claude
      const tb = j.log.findIndex((l) => l.startsWith('Traceback'));
      const detail = (tb >= 0 ? j.log.slice(tb) : j.log.slice(-12)).filter((l) => !l.startsWith('[cadencia]')).slice(-14).join('\n');
      reject(new Error(`Blender terminó con error (código ${code}).\n${detail}`));
    });
  });
}

/** Fotogramas PNG → WebM VP9 con transparencia, MP4 H.264 opaco o una imagen PNG si es un fotograma suelto. */
async function encode(j: Internal, p: Project): Promise<string> {
  const framesDir = path.join(j.dir, 'frames');
  const outDir = path.join(dataDir(j.pid), 'generated');
  const name = `${slug(j.job.label.replace(/^3D · /, '3d-'))}-${j.job.id.slice(0, 4)}`;
  const still = path.join(framesDir, 'still.png');
  if (fs.existsSync(still)) {
    const out = path.join(outDir, `${name}.png`);
    fs.copyFileSync(still, out);
    return out;
  }
  const pngs = fs.readdirSync(framesDir).filter((f) => /^f_\d+\.png$/.test(f)).sort();
  if (!pngs.length) throw new Error('Blender no generó ningún fotograma');
  const first = Number(/\d+/.exec(pngs[0])![0]);
  const digits = /\d+/.exec(pngs[0])![0].length;
  setJob(j, { status: 'encoding', progress: 0.9 });
  const transparent = params(j, p).transparent as boolean;
  const input = ['-y', '-framerate', String(p.fps), '-start_number', String(first), '-i', path.join(framesDir, `f_%0${digits}d.png`)];
  let out: string;
  if (transparent) {
    out = path.join(outDir, `${name}.webm`);
    await run([...input, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '18', '-deadline', 'good', '-cpu-used', '4', '-row-mt', '1', '-auto-alt-ref', '0', '-an', out]);
  } else {
    out = path.join(outDir, `${name}.mp4`);
    const enc = (await hasNvenc()) ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-cq', '16', '-b:v', '0'] : ['-c:v', 'libx264', '-preset', 'medium', '-crf', '16'];
    await run([...input, '-vf', 'format=yuv420p', ...enc, '-movflags', '+faststart', '-an', out]);
  }
  // los PNG ocupan mucho: se borran (la escena .blend se queda para volver a renderizar)
  fs.rmSync(framesDir, { recursive: true, force: true });
  return out;
}

function waitReady(pid: string, mid: string, ms = 20 * 60_000): Promise<MediaItem> {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const m = store.get(pid).project.media.find((x) => x.id === mid);
      if (!m) return reject(new Error('El medio desapareció'));
      if (m.status === 'ready') return resolve(m);
      if (m.status === 'error') return reject(new Error(m.error ?? 'No se pudo procesar el render'));
      if (Date.now() - t0 > ms) return reject(new Error('El render tardó demasiado en procesarse'));
      setTimeout(tick, 300);
    };
    tick();
  });
}

const TRACK = '3D';

/** Importa el render y, si hay `at`, lo coloca en una pista de video «3D» libre, encima del resto. */
async function place(j: Internal, file: string): Promise<{ mediaId: string; clipId?: string }> {
  const { pid, req, author, runId } = j;
  const [m] = await importFiles(pid, [file], { gen3d: { mode: req.mode, label: j.job.label, source: req.path, jobId: j.job.id } });
  if (!m) throw new Error('No se pudo importar el render');
  const ready = await waitReady(pid, m.id);
  if (req.at == null) return { mediaId: m.id };
  const p = store.get(pid).project;
  const start = Math.max(0, Math.round(req.at));
  const dur = ready.kind === 'image' ? Math.round(Math.max(1, Number(req.seconds ?? 4)) * p.fps) : Math.round(ready.duration * p.fps);
  const end = start + dur;
  let track = p.tracks.find(
    (t) => t.kind === 'video' && t.name.startsWith(TRACK) && !p.clips.some((c) => c.trackId === t.id && c.start < end && clipEnd(c) > start),
  );
  if (!track) {
    const n = p.tracks.filter((t) => t.kind === 'video' && t.name.startsWith(TRACK)).length;
    const name = n ? `${TRACK} ${n + 1}` : TRACK;
    // en los videos hechos con Claude el fondo animado es una pista de texto «Fondo» encima del video: el 3D va justo encima de ella
    const bg = p.tracks.find((t) => t.kind === 'text' && t.name === BG_TRACK);
    store.apply(pid, [{ op: 'addTrack', kind: 'video', name, ...(bg ? { above: bg.id } : {}) }], { author, runId });
    track = store.get(pid).project.tracks.find((t) => t.name === name)!;
  }
  const before = new Set(store.get(pid).project.clips.map((c) => c.id));
  store.apply(
    pid,
    [{ op: 'addMediaClip', mediaId: m.id, trackId: track.id, start, ...(ready.kind === 'image' ? {} : { sourceOut: ready.duration }) }],
    { author, runId },
    `Render 3D: ${j.job.label}`,
  );
  const clip = store.get(pid).project.clips.find((c) => !before.has(c.id));
  if (clip && ready.kind === 'image' && clip.dur !== dur) store.apply(pid, [{ op: 'updateClips', ids: [clip.id], patch: { dur } }], { author, runId });
  return { mediaId: m.id, clipId: clip?.id };
}

/** filtro del selector de archivos de Windows para modelos 3D */
export const MODEL_FILTER = `Modelos 3D|${MODEL_EXT.map((e) => `*${e}`).join(';')}|Todos los archivos|*.*`;

/** Modelos 3D en las carpetas habituales del usuario y los ya usados en el proyecto (los más recientes primero). */
export function findModels(query = '', pid?: string) {
  const home = os.homedir();
  const roots = ['Downloads', 'Desktop', 'Documents', '3D Objects', 'OneDrive\\Desktop', 'OneDrive\\Documents'].map((d) => path.join(home, d));
  const q = query.trim().toLowerCase();
  const out = new Map<string, { path: string; size: number; mtime: number }>();
  const add = (f: string) => {
    if (out.has(f) || !MODEL_EXT.includes(path.extname(f).toLowerCase())) return;
    if (q && !path.basename(f).toLowerCase().includes(q)) return;
    try {
      const st = fs.statSync(f);
      if (st.isFile()) out.set(f, { path: f, size: st.size, mtime: st.mtimeMs });
    } catch {
      /* sin acceso */
    }
  };
  if (pid) for (const m of store.get(pid).project.media) if (m.gen3d?.source) add(m.gen3d.source);
  const walk = (dir: string, depth: number) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (depth > 0) walk(full, depth - 1);
      } else add(full);
      if (out.size > 400) return;
    }
  };
  for (const r of roots) walk(r, 3);
  return [...out.values()].sort((a, b) => b.mtime - a.mtime).slice(0, 40);
}
