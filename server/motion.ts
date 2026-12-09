// Movimiento: estabilización (vidstab), rampas de velocidad (setpts por tramos) y seguimiento
// de cara/persona (MediaPipe) convertido en keyframes de posición.
// La estabilización y las rampas crean un MEDIO DERIVADO (un archivo nuevo, oculto en Medios)
// y los clips pasan a usarlo en un solo paso del historial: deshacer vuelve al original.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { propAt } from '../shared/anim';
import { clipEnd, uid, type Op } from '../shared/ops';
import { rampMap, setptsExpr, type RampPoints } from '../shared/ramp';
import { ASPECTS, type Clip, type Keyframe, type Mask, type MediaItem, type Project } from '../shared/types';
import { srcToCanvas, type MaskFollow, type TrackPt } from '../shared/track';
import { ROOT, WORKSPACE, mediaDir, projectDir } from './config';
import { applyLut, filterPath } from './luts';
import { hasNvenc, importFiles, run } from './media';
import { store } from './store';
import { PY } from './transcribe';

type Ctx = { author: 'user' | 'claude'; runId?: string };

const media = (pid: string, mid: string) => store.get(pid).project.media.find((x) => x.id === mid);
const update = (pid: string, mid: string, patch: Partial<MediaItem>) => store.apply(pid, [{ op: 'updateMedia', id: mid, patch }], { author: 'user' });

async function videoArgs(cq: number) {
  return (await hasNvenc())
    ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', String(cq), '-b:v', '0', '-g', '15', '-bf', '0']
    : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(cq - 1), '-g', '15', '-bf', '0'];
}

function waitReady(pid: string, mid: string, ms = 30 * 60_000): Promise<MediaItem> {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const m = media(pid, mid);
      if (!m) return reject(new Error('El medio desapareció'));
      if (m.status === 'ready') return resolve(m);
      if (m.status === 'error') return reject(new Error(m.error ?? 'No se pudo procesar'));
      if (Date.now() - t0 > ms) return reject(new Error('Tardó demasiado en procesarse'));
      setTimeout(tick, 300);
    };
    tick();
  });
}

/** Importa un archivo generado como medio derivado del original y hereda su LUT. */
async function importDerived(pid: string, parent: MediaItem, file: string, kind: 'stab' | 'ramp', name: string, extra: Partial<MediaItem> = {}) {
  const [m] = await importFiles(pid, [file], { name, derivedFrom: parent.id, derivedKind: kind, ...extra });
  if (!m) throw new Error('No se pudo importar el resultado');
  const ready = await waitReady(pid, m.id);
  if (parent.lut?.status === 'ready') await applyLut(pid, m.id, parent.lut.name).catch(() => undefined);
  return ready;
}

const derivedDir = (pid: string) => {
  const d = path.join(projectDir(pid), 'derived');
  fs.mkdirSync(d, { recursive: true });
  return d;
};

const safeName = (s: string) => s.replace(/\.[^.]+$/, '').replace(/[^\w\-áéíóúñÁÉÍÓÚÑ]+/g, '_').slice(0, 40);

function progressOf(duration: number, onProgress: (p: number) => void) {
  return (line: string) => {
    const mt = /^out_time_ms=(\d+)/.exec(line);
    if (mt && duration > 0) onProgress(Math.min(1, Number(mt[1]) / 1e6 / duration));
  };
}

// ---------------- Estabilización ----------------

let stabQueue: Promise<unknown> = Promise.resolve();

/** Estabiliza un medio de video (strength 0..1) y cambia todos sus clips a la versión estable. */
export function stabilize(pid: string, mid: string, strength = 0.5, ctx: Ctx = { author: 'user' }) {
  let m = media(pid, mid);
  if (!m || m.kind !== 'video') throw new Error('Solo se pueden estabilizar videos');
  // si ya es la versión estable, se trabaja sobre el original
  if (m.derivedKind === 'stab' && m.derivedFrom) m = media(pid, m.derivedFrom)!;
  const orig = m;
  strength = Math.max(0, Math.min(1, strength));
  const done = orig.stab?.status === 'ready' && orig.stab.mediaId && Math.abs(orig.stab.strength - strength) < 0.01 && media(pid, orig.stab.mediaId)?.status === 'ready';
  if (done) {
    swapMedia(pid, orig.id, orig.stab!.mediaId!, `Estabilizar ${orig.name}`, ctx);
    return Promise.resolve({ mediaId: orig.stab!.mediaId! });
  }
  update(pid, orig.id, { stab: { status: 'processing', progress: 0, strength } });
  const job = stabQueue.then(async () => {
    try {
      const dir = mediaDir(pid, orig.id);
      const trf = path.join(dir, `stab-${Math.round(strength * 100)}.trf`);
      const shakiness = Math.round(4 + strength * 6);
      const smoothing = Math.round(8 + strength * 42);
      const report = (p: number) => update(pid, orig.id, { stab: { status: 'processing', progress: Math.round(p * 100) / 100, strength } });
      let last = 0;
      const throttled = (p: number) => {
        if (p - last >= 0.03) {
          last = p;
          report(p);
        }
      };
      if (!fs.existsSync(trf)) {
        await run(['-y', '-i', orig.path, '-an', '-vf', `vidstabdetect=shakiness=${shakiness}:accuracy=15:result=${filterPath(trf)}`, '-progress', 'pipe:1', '-nostats', '-f', 'null', '-'], progressOf(orig.duration, (p) => throttled(p * 0.45)));
      }
      const out = path.join(derivedDir(pid), `${safeName(orig.name)}-estable-${uid(4)}.mp4`);
      await run(
        [
          '-y', '-i', orig.path,
          '-vf', `vidstabtransform=input=${filterPath(trf)}:smoothing=${smoothing}:optzoom=1:zoomspeed=0.2:interpol=bicubic,unsharp=5:5:0.5:3:3:0.2,format=yuv420p`,
          ...(await videoArgs(17)),
          '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-progress', 'pipe:1', '-nostats', out,
        ],
        progressOf(orig.duration, (p) => throttled(0.45 + p * 0.4)),
      );
      report(0.88);
      const cur = media(pid, orig.id)!;
      const d = await importDerived(pid, cur, out, 'stab', `${cur.name.replace(/\.[^.]+$/, '')} · estable`, {
        transcript: cur.transcript,
        transcriptStatus: cur.transcriptStatus === 'ready' ? 'ready' : 'none',
        beats: cur.beats,
        bpm: cur.bpm,
        downbeat: cur.downbeat,
      });
      update(pid, orig.id, { stab: { status: 'ready', strength, mediaId: d.id } });
      swapMedia(pid, orig.id, d.id, `Estabilizar ${orig.name}`, ctx);
      return { mediaId: d.id };
    } catch (e) {
      update(pid, orig.id, { stab: { status: 'error', strength, error: e instanceof Error ? e.message : String(e) } });
      throw e;
    }
  });
  stabQueue = job.catch(() => undefined);
  return job;
}

/** Quita la estabilización: los clips vuelven al original. */
export function unstabilize(pid: string, mid: string, ctx: Ctx = { author: 'user' }) {
  const m = media(pid, mid);
  if (!m) throw new Error('Medio no encontrado');
  const orig = m.derivedKind === 'stab' && m.derivedFrom ? media(pid, m.derivedFrom) : m;
  const stable = orig?.stab?.mediaId;
  if (!orig || !stable) throw new Error('Ese video no está estabilizado');
  swapMedia(pid, stable, orig.id, `Quitar estabilización de ${orig.name}`, ctx);
}

/** Cambia el medio de todos los clips (mismo tiempo: no cambia in/dur). */
function swapMedia(pid: string, from: string, to: string, label: string, ctx: Ctx) {
  const ids = store.get(pid).project.clips.filter((c) => c.mediaId === from).map((c) => c.id);
  if (!ids.length) return;
  store.apply(pid, [{ op: 'updateClips', ids, patch: { mediaId: to } }], ctx, label);
}

// ---------------- Rampas de velocidad ----------------

/** Mueve los clips posteriores de la pista para que el cambio de duración no pise ni deje huecos. */
function rippleOps(p: Project, c: Clip, delta: number): Op[] {
  if (!delta) return [];
  const later = p.clips.filter((x) => x.trackId === c.trackId && x.id !== c.id && x.start >= clipEnd(c) - 1);
  if (!later.length) return [];
  return [{ op: 'moveClips', moves: later.map((x) => ({ id: x.id, start: x.start + delta })) }];
}

const rampBusy = new Set<string>();

let rubberband: Promise<boolean> | undefined;
/** rubberband cambia la velocidad sin cambiar el tono (voz natural); no todas las compilaciones de FFmpeg lo traen */
const hasRubberband = () =>
  (rubberband ??= new Promise((resolve) =>
    execFile('ffmpeg', ['-hide_banner', '-filters'], { windowsHide: true, maxBuffer: 4 << 20 }, (e, out) => resolve(!e && /\srubberband\s/.test(out))),
  ));

/** atempo admite 0.5..100: por debajo se encadena */
function atempoChain(t: number) {
  const parts: string[] = [];
  while (t < 0.5) {
    parts.push('atempo=0.5');
    t /= 0.5;
  }
  parts.push(`atempo=${t.toFixed(4)}`);
  return parts.join(',');
}

/**
 * Filtro de audio para la rampa: el mismo mapa tiempo de fuente → salida que el video, con el tono intacto.
 * Con rubberband, un solo flujo con el tempo cambiando por comandos (sin cortes); si no, tramos con atempo.
 */
export function rampAudioGraph(inv: [number, number][], outLen: number, rb: boolean) {
  const segs = inv.slice(0, -1).map(([s0, o0], i) => {
    const [s1, o1] = inv[i + 1];
    return { s0, s1, tempo: Math.max(0.1, Math.min(10, (s1 - s0) / Math.max(1e-6, o1 - o0))) };
  });
  const head = '[0:a]aresample=48000,asetpts=PTS-STARTPTS';
  const tail = `apad,atrim=end=${outLen.toFixed(4)}[aout]`;
  if (rb) {
    const cmds = segs.map((s) => `${s.s0.toFixed(4)} rubberband tempo ${s.tempo.toFixed(4)}`).join(';');
    return `${head},asendcmd=c='${cmds}',rubberband=tempo=${segs[0].tempo.toFixed(4)}:transients=mixed:formant=preserved:channels=together,${tail}`;
  }
  const n = segs.length;
  const split = `${head},asplit=${n}${segs.map((_, i) => `[s${i}]`).join('')}`;
  const parts = segs.map((s, i) => `[s${i}]atrim=${s.s0.toFixed(4)}:${s.s1.toFixed(4)},asetpts=PTS-STARTPTS,${atempoChain(s.tempo)}[t${i}]`);
  return `${split};${parts.join(';')};${segs.map((_, i) => `[t${i}]`).join('')}concat=n=${n}:v=0:a=1,${tail}`;
}

/** Aplica una curva de velocidad a un clip de video. */
export async function rampClip(pid: string, clipId: string, preset: string, points: RampPoints, ctx: Ctx = { author: 'user' }, audio = true) {
  const p = store.get(pid).project;
  const c = p.clips.find((x) => x.id === clipId);
  if (!c || c.kind !== 'video' || !c.mediaId) throw new Error('Las rampas de velocidad son para clips de video');
  if (rampBusy.has(clipId)) throw new Error('Ese clip ya está procesando una rampa');
  if (points.length < 2) throw new Error('La curva necesita al menos dos puntos');
  points = points.map(([u, v]) => [Math.max(0, Math.min(1, u)), Math.max(0.1, Math.min(10, v))]);
  const orig = c.ramp?.orig ?? { mediaId: c.mediaId, in: c.in, dur: c.dur, speed: c.speed };
  const m = media(pid, orig.mediaId);
  if (!m || m.status !== 'ready') throw new Error('El video todavía se está procesando');
  rampBusy.add(clipId);
  try {
    const srcStart = orig.in / p.fps;
    const srcLen = (orig.dur * orig.speed) / p.fps;
    const { outLen, inv } = rampMap(points, srcLen);
    const frames = Math.max(2, Math.round(outLen * p.fps));
    const out = path.join(derivedDir(pid), `${safeName(m.name)}-rampa-${uid(5)}.mp4`);
    const withAudio = audio && m.hasAudio;
    const vf = `[0:v]setpts=PTS-STARTPTS,setpts=(${setptsExpr(inv)})/TB,fps=${p.fps},format=yuv420p[vout]`;
    const graph = withAudio ? `${vf};${rampAudioGraph(inv, outLen, await hasRubberband())}` : vf;
    await run([
      '-y', '-ss', srcStart.toFixed(4), '-t', (srcLen + 0.2).toFixed(4), '-i', m.path,
      '-filter_complex', graph, '-map', '[vout]', ...(withAudio ? ['-map', '[aout]', '-c:a', 'aac', '-b:a', '192k'] : []),
      '-frames:v', String(frames), ...(await videoArgs(17)), '-movflags', '+faststart', out,
    ]);
    const name = `${m.name.replace(/\.[^.]+$/, '')} · rampa`;
    // el audio acelerado no se transcribe (las palabras ya no caerían en su sitio)
    const d = await importDerived(pid, m, out, 'ramp', name, { transcriptStatus: 'ready', transcript: [] });
    const p2 = store.get(pid).project;
    const cur = p2.clips.find((x) => x.id === clipId);
    if (!cur) throw new Error('El clip ya no existe');
    const dur = Math.min(frames, Math.floor(d.duration * p.fps));
    const delta = dur - cur.dur;
    const patch: Op = { op: 'updateClips', ids: [clipId], patch: { mediaId: d.id, in: 0, speed: 1, dur, ramp: { preset, points, orig, audio: withAudio } } };
    const ops = delta > 0 ? [...rippleOps(p2, cur, delta), patch] : [patch, ...rippleOps(p2, cur, delta)];
    store.apply(pid, ops, ctx, `Rampa de velocidad «${preset}»`);
    return { dur, delta };
  } finally {
    rampBusy.delete(clipId);
  }
}

/** Quita la rampa: el clip vuelve a su medio, entrada, duración y velocidad originales. */
export function removeRamp(pid: string, clipId: string, ctx: Ctx = { author: 'user' }) {
  const p = store.get(pid).project;
  const c = p.clips.find((x) => x.id === clipId);
  if (!c?.ramp) throw new Error('Ese clip no tiene rampa');
  const { orig } = c.ramp;
  const delta = orig.dur - c.dur;
  const patch: Op = { op: 'updateClips', ids: [clipId], patch: { mediaId: orig.mediaId, in: orig.in, dur: orig.dur, speed: orig.speed, ramp: null } };
  const ops = delta > 0 ? [...rippleOps(p, c, delta), patch] : [patch, ...rippleOps(p, c, delta)];
  store.apply(pid, ops, ctx, 'Quitar rampa de velocidad');
}

// ---------------- Seguimiento ----------------

const FACE_MODEL = path.join(WORKSPACE, 'models', 'blaze_face_short_range.tflite');
const SEG_MODEL = path.join(WORKSPACE, 'models', 'selfie_segmenter.tflite');
const TRACK_SCRIPT = path.join(ROOT, 'server', 'track_worker.py');

interface TrackData {
  v?: number;
  fps: number;
  n: number;
  face: (TrackPt | null)[];
  /** cabeza estimada por la silueta (sirve de lejos o de espaldas) */
  head?: (TrackPt | null)[];
  person: (TrackPt | null)[];
  faceFound: number;
}

/** Trayectoria a usar: la cara si se vio lo bastante; si no, la cabeza estimada; si no, la persona. */
function pick(tr: TrackData, target: 'face' | 'person') {
  if (target === 'person') return { target, list: tr.person, other: tr.face };
  if (tr.faceFound >= tr.n * 0.15) return { target, list: tr.face, other: tr.head ?? tr.person };
  if (tr.head?.some(Boolean)) return { target: 'face' as const, list: tr.head, other: tr.person };
  return { target: 'person' as const, list: tr.person, other: tr.face };
}

const trackFile = (pid: string, mid: string) => path.join(mediaDir(pid, mid), 'track.json');
let trackQueue: Promise<unknown> = Promise.resolve();

/** Analiza (una vez) dónde está la cara y la persona en cada fotograma del medio. */
export function analyzeTrack(pid: string, mid: string): Promise<TrackData> {
  const file = trackFile(pid, mid);
  if (fs.existsSync(file)) {
    const old = JSON.parse(fs.readFileSync(file, 'utf8')) as TrackData;
    // análisis de versiones anteriores (sin caras lejanas ni cabeza): se rehace
    if (old.v === 2) return Promise.resolve(old);
  }
  const job = trackQueue.then(async () => {
    const m = media(pid, mid);
    if (!m || m.kind !== 'video') throw new Error('Solo se puede seguir algo en un video');
    if (!fs.existsSync(PY) || !fs.existsSync(FACE_MODEL) || !fs.existsSync(SEG_MODEL)) throw new Error('Falta instalar el seguimiento (npm run setup:fondo)');
    const k = 512 / Math.max(m.width, m.height);
    const w = Math.max(2, Math.round((m.width * k) / 2) * 2);
    const h = Math.max(2, Math.round((m.height * k) / 2) * 2);
    const total = Math.max(1, Math.round(m.duration * (m.fps || 30)));
    update(pid, mid, { track: { status: 'processing', progress: 0 } });
    const tmp = file + '.tmp';
    try {
      await new Promise<void>((resolve, reject) => {
        const proc = spawn(PY, ['-I', TRACK_SCRIPT, FACE_MODEL, SEG_MODEL, m.path, tmp, String(w), String(h), String(m.fps || 30)], { windowsHide: true });
        let err = '';
        let buf = '';
        let last = 0;
        proc.stdout.on('data', (d) => {
          buf += d;
          const lines = buf.split(/\r?\n/);
          buf = lines.pop() ?? '';
          for (const l of lines) {
            const mt = /^p (\d+)/.exec(l);
            if (!mt) continue;
            const pr = Math.min(1, Number(mt[1]) / total);
            if (pr - last >= 0.04) {
              last = pr;
              update(pid, mid, { track: { status: 'processing', progress: Math.round(pr * 100) / 100 } });
            }
          }
        });
        proc.stderr.on('data', (d) => (err += d));
        proc.on('error', reject);
        proc.on('close', (code) => {
          if (code === 0) return resolve();
          const lastLines = err.trim().split('\n').filter((l) => !/^(W|I|E)\d{4}|INFO:|WARNING:|Source Location|engine_factory|^\s*$/.test(l)).slice(-2).join(' ');
          reject(new Error(lastLines || 'Falló el seguimiento'));
        });
      });
      fs.renameSync(tmp, file);
      update(pid, mid, { track: { status: 'ready' } });
      return JSON.parse(fs.readFileSync(file, 'utf8')) as TrackData;
    } catch (e) {
      fs.rmSync(tmp, { force: true });
      update(pid, mid, { track: { status: 'error', error: e instanceof Error ? e.message : String(e) } });
      throw e;
    }
  });
  trackQueue = job.catch(() => undefined);
  return job;
}

/** El clip de video sobre el que está el clip `c` (el que más tiempo coincide). */
function videoUnder(p: Project, c: Clip, mediaId?: string) {
  const cands = p.clips.filter((v) => v.id !== c.id && v.kind === 'video' && v.mediaId && (!mediaId || v.mediaId === mediaId) && v.start < clipEnd(c) && clipEnd(v) > c.start);
  const overlap = (v: Clip) => Math.min(clipEnd(v), clipEnd(c)) - Math.max(v.start, c.start);
  return cands.sort((a, b) => overlap(b) - overlap(a))[0];
}

/**
 * Hace que un texto, sticker o imagen siga a la cara (o a la persona) del video que tiene debajo.
 * Conserva la distancia que tenga respecto a la cara en su primer fotograma; con `scale`, también crece
 * y encoge con ella. Genera keyframes de posición (y escala) cada 2 fotogramas.
 */
export async function followClip(pid: string, clipId: string, target: 'face' | 'person' = 'face', scale = false, ctx: Ctx = { author: 'user' }) {
  let p = store.get(pid).project;
  const c0 = p.clips.find((x) => x.id === clipId);
  if (!c0) throw new Error('Clip no encontrado');
  const v0 = videoUnder(p, c0);
  if (!v0) throw new Error('No hay ningún video debajo de ese clip para seguir');
  const tr = await analyzeTrack(pid, v0.mediaId!);
  p = store.get(pid).project;
  const c = p.clips.find((x) => x.id === clipId);
  const v = c && videoUnder(p, c, v0.mediaId);
  if (!c || !v) throw new Error('El clip cambió mientras se analizaba');
  const m = p.media.find((x) => x.id === v.mediaId)!;
  const chosen = pick(tr, target);
  target = chosen.target;
  const { list, other } = chosen;
  const { w: W, h: H } = ASPECTS[p.aspect];

  /** Punto (px del lienzo) y tamaño del objetivo en el fotograma F del timeline. */
  const at = (F: number) => {
    const fv = Math.max(0, Math.min(v.dur - 1, F - v.start));
    const src = (v.in + fv * v.speed) / p.fps;
    const i = Math.max(0, Math.min(tr.n - 1, Math.round(src * tr.fps)));
    const pt = list[i] ?? other[i] ?? [0.5, 0.4, 0.3];
    return srcToCanvas(W, H, m.width, m.height, v, fv, pt);
  };

  const anchor = c.kind === 'text' && c.text ? { x: (c.text.x ?? 0.5) * W, y: c.text.y * H } : { x: W / 2, y: H / 2 };
  const x0 = propAt(c, 'x', 0);
  const y0 = propAt(c, 'y', 0);
  const s0 = propAt(c, 'scale', 0);
  // trayectoria fotograma a fotograma, suavizada con una media centrada (quita el temblor del detector)
  const raw = Array.from({ length: c.dur }, (_, f) => at(c.start + f));
  const R = 4;
  const smooth = raw.map((_, f) => {
    let x = 0;
    let y = 0;
    let size = 0;
    let n = 0;
    for (let j = Math.max(0, f - R); j <= Math.min(raw.length - 1, f + R); j++, n++) {
      x += raw[j].x;
      y += raw[j].y;
      size += raw[j].size;
    }
    return { x: x / n, y: y / n, size: size / n };
  });
  const S0 = smooth[0];
  // distancia del clip a la cara en su primer fotograma: se conserva
  const off = { x: anchor.x + x0 - S0.x, y: anchor.y + y0 - S0.y };
  const xs: Keyframe[] = [];
  const ys: Keyframe[] = [];
  const ss: Keyframe[] = [];
  for (let f = 0; f <= c.dur; f += 2) {
    const ff = Math.min(f, c.dur - 1);
    const P = smooth[ff];
    const r = scale ? P.size / S0.size : 1;
    xs.push({ f: ff, v: Math.round((P.x + off.x * r - anchor.x) * 10) / 10, ease: 'linear' });
    ys.push({ f: ff, v: Math.round((P.y + off.y * r - anchor.y) * 10) / 10, ease: 'linear' });
    if (scale) ss.push({ f: ff, v: Math.round(s0 * r * 1000) / 1000, ease: 'linear' });
    if (ff === c.dur - 1) break;
  }
  const ops: Op[] = [
    { op: 'setKeyframes', id: clipId, prop: 'x', keyframes: xs },
    { op: 'setKeyframes', id: clipId, prop: 'y', keyframes: ys },
    ...(scale ? [{ op: 'setKeyframes' as const, id: clipId, prop: 'scale' as const, keyframes: ss }] : []),
    { op: 'updateClips', ids: [clipId], patch: { follow: { mediaId: m.id, target, scale } } },
  ];
  store.apply(pid, ops, ctx, target === 'face' ? 'Seguir la cara' : 'Seguir a la persona');
  return { target, keyframes: xs.length };
}

/** Deja de seguir: quita los keyframes generados y deja el clip donde empezaba. */
export function unfollowClip(pid: string, clipId: string, ctx: Ctx = { author: 'user' }) {
  const c = store.get(pid).project.clips.find((x) => x.id === clipId);
  if (!c?.follow) throw new Error('Ese clip no está siguiendo nada');
  const x = propAt(c, 'x', 0);
  const y = propAt(c, 'y', 0);
  const s = propAt(c, 'scale', 0);
  const ops: Op[] = [
    { op: 'setKeyframes', id: clipId, prop: 'x', keyframes: [] },
    { op: 'setKeyframes', id: clipId, prop: 'y', keyframes: [] },
    ...(c.follow.scale ? [{ op: 'setKeyframes' as const, id: clipId, prop: 'scale' as const, keyframes: [] }] : []),
    { op: 'updateClips', ids: [clipId], patch: { follow: null, transform: { x, y, ...(c.follow.scale ? { scale: s } : {}) } } },
  ];
  store.apply(pid, ops, ctx, 'Dejar de seguir');
}

// ---------------- Máscaras que siguen ----------------

/**
 * Hace que la máscara de un clip de video siga a la cara (o persona) de ese mismo video.
 * Si el clip no tiene máscara, crea una elipse con borde suave alrededor de la cara.
 * La máscara conserva su forma y su distancia al objetivo; con `scale`, crece y encoge con él.
 */
export async function followMask(pid: string, clipId: string, target: 'face' | 'person' = 'face', scale = true, ctx: Ctx = { author: 'user' }) {
  let p = store.get(pid).project;
  const c0 = p.clips.find((x) => x.id === clipId);
  if (!c0 || c0.kind !== 'video' || !c0.mediaId) throw new Error('La máscara que sigue es para clips de video');
  const tr = await analyzeTrack(pid, c0.mediaId);
  p = store.get(pid).project;
  const c = p.clips.find((x) => x.id === clipId);
  if (!c || c.mediaId !== c0.mediaId) throw new Error('El clip cambió mientras se analizaba');
  const m = p.media.find((x) => x.id === c.mediaId)!;
  const chosen = pick(tr, target);
  // muestras cada 2 fotogramas del análisis en el tramo del medio que usa el clip, suavizadas
  const step = 2;
  const t0s = c.in / p.fps;
  const t1s = (c.in + c.dur * c.speed) / p.fps;
  const from = Math.max(0, Math.floor(t0s * tr.fps) - 4);
  const to = Math.min(tr.n - 1, Math.ceil(t1s * tr.fps) + 4);
  const ptAt = (i: number): TrackPt => chosen.list[i] ?? chosen.other[i] ?? [0.5, 0.4, 0.3];
  const pts: TrackPt[] = [];
  const R = 4;
  for (let i = from; i <= to; i += step) {
    let x = 0;
    let y = 0;
    let s = 0;
    let n = 0;
    for (let j = Math.max(0, i - R); j <= Math.min(tr.n - 1, i + R); j++, n++) {
      const q = ptAt(j);
      x += q[0];
      y += q[1];
      s += q[2];
    }
    pts.push([Math.round((x / n) * 1e4) / 1e4, Math.round((y / n) * 1e4) / 1e4, Math.round((s / n) * 1e4) / 1e4]);
  }
  const follow: MaskFollow = { mediaId: m.id, target: chosen.target, scale, tfps: tr.fps, from, step, pts, t0: t0s };
  let mask: Mask;
  if (c.fx?.mask) {
    mask = { ...c.fx.mask, follow };
  } else {
    // elipse alrededor de la cara (o de la cabeza/persona) en el primer fotograma
    const { w: W, h: H } = ASPECTS[p.aspect];
    const P = srcToCanvas(W, H, m.width, m.height, c, 0, pts[Math.max(0, Math.min(pts.length - 1, Math.round((t0s * tr.fps - from) / step)))]);
    const big = chosen.target === 'person' ? 1.1 : 2.2;
    mask = { shape: 'ellipse', x: P.x / W, y: P.y / H, w: Math.min(1.5, (P.size * big) / W), h: Math.min(1.5, (P.size * big * 1.3) / H), feather: 0.35, invert: false, follow };
  }
  store.apply(pid, [{ op: 'updateClips', ids: [clipId], patch: { fx: { mask: null } } }, { op: 'updateClips', ids: [clipId], patch: { fx: { mask } } }], ctx, chosen.target === 'face' ? 'Máscara que sigue la cara' : 'Máscara que sigue a la persona');
  return { target: chosen.target, samples: pts.length };
}

/** La máscara deja de seguir y se queda donde estaba al principio. */
export function unfollowMask(pid: string, clipId: string, ctx: Ctx = { author: 'user' }) {
  const c = store.get(pid).project.clips.find((x) => x.id === clipId);
  if (!c?.fx?.mask?.follow) throw new Error('La máscara de ese clip no sigue nada');
  store.apply(pid, [{ op: 'updateClips', ids: [clipId], patch: { fx: { mask: { follow: null } } } }], ctx, 'La máscara deja de seguir');
}
