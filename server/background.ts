// Fondo con IA: una máscara de persona por fotograma (MediaPipe Selfie Segmenter, local y gratis)
// y copias del medio con el fondo desenfocado (MP4) o quitado (WebM VP9 con transparencia).
// Como los LUTs, se hornea una vez: proxy para el visor, intermedio de 1080p para exportar
// y versión completa bajo demanda para 4K. La máscara se calcula una sola vez por medio.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { MediaItem } from '../shared/types';
import { ROOT, WORKSPACE, fileUrl, mediaDir } from './config';
import { ensureFullLut, graded } from './luts';
import { hasNvenc, run } from './media';
import { store } from './store';
import { PY } from './transcribe';

export const MODEL = path.join(WORKSPACE, 'models', 'selfie_segmenter.tflite');
const SCRIPT = path.join(ROOT, 'server', 'segment_worker.py');
const pexec = promisify(execFile);

type Which = 'proxy' | 'edit' | 'full';
type Mode = 'blur' | 'remove';

let available = false;
export async function bgAvailable() {
  if (available) return true;
  if (!fs.existsSync(PY) || !fs.existsSync(MODEL)) return false;
  try {
    await pexec(PY, ['-I', '-c', 'import mediapipe, cv2']);
    available = true;
  } catch {
    /* sin instalar */
  }
  return available;
}

const maskFile = (pid: string, mid: string) => path.join(mediaDir(pid, mid), 'bg_mask.mp4');
const ext = (mode: Mode) => (mode === 'remove' ? 'webm' : 'mp4');
export const bgFile = (pid: string, mid: string, which: Which, mode: Mode) => path.join(mediaDir(pid, mid), `${which}_bg.${ext(mode)}`);

function removeBaked(pid: string, mid: string) {
  for (const w of ['proxy', 'edit', 'full'] as const) for (const mo of ['blur', 'remove'] as const) fs.rmSync(bgFile(pid, mid, w, mo), { force: true });
}

const media = (pid: string, mid: string) => store.get(pid).project.media.find((x) => x.id === mid);
const update = (pid: string, mid: string, patch: Partial<MediaItem>) => store.apply(pid, [{ op: 'updateMedia', id: mid, patch }], { author: 'user' });

/** Proxy sin fondo con IA: el del LUT si lo hay, si no el normal. */
function baseProxyUrl(pid: string, m: MediaItem) {
  const lut = graded(pid, m, 'proxy');
  return m.lut?.status === 'ready' && fs.existsSync(lut) ? `${fileUrl(pid, 'media', m.id, 'proxy_lut.mp4')}?v=${Date.now().toString(36)}` : fileUrl(pid, 'media', m.id, 'proxy.mp4');
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
function sizeFor(m: MediaItem, short: number) {
  const s = Math.min(m.width, m.height);
  const k = s > short ? short / s : 1;
  return { w: even(m.width * k), h: even(m.height * k) };
}

/** Máscara (blanco = persona) a ~512 px por el lado largo, con el progreso en `onFrames`. */
function makeMask(pid: string, m: MediaItem, onFrames: (n: number) => void) {
  const out = maskFile(pid, m.id);
  if (fs.existsSync(out)) return Promise.resolve();
  const k = 512 / Math.max(m.width, m.height);
  const w = even(m.width * k);
  const h = even(m.height * k);
  const tmp = out.replace(/\.mp4$/, '.tmp.mp4');
  return new Promise<void>((resolve, reject) => {
    const p = spawn(PY, ['-I', SCRIPT, MODEL, m.path, tmp, String(w), String(h), String(m.fps || 30)], { windowsHide: true });
    let err = '';
    let buf = '';
    p.stdout.on('data', (d) => {
      buf += d;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const l of lines) {
        const mt = /^p (\d+)/.exec(l);
        if (mt) onFrames(Number(mt[1]));
      }
    });
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => {
      if (code === 0) {
        fs.renameSync(tmp, out);
        resolve();
      } else {
        fs.rmSync(tmp, { force: true });
        // MediaPipe escribe mucho por stderr: solo interesa el final
        const last = err.trim().split('\n').filter((l) => !/^(W|I)\d{4}|INFO:|WARNING:/.test(l)).slice(-2).join(' ');
        reject(new Error(last || 'Falló la segmentación'));
      }
    });
  });
}

/** Fuente sobre la que se hornea: la graduada con LUT si la hay. */
async function inputFor(pid: string, m: MediaItem, which: Which) {
  if (m.lut?.status !== 'ready') return m.path;
  if (which === 'full') {
    await ensureFullLut(pid, m);
    return graded(pid, m, 'full');
  }
  const f = graded(pid, m, 'edit');
  return fs.existsSync(f) ? f : m.path;
}

async function bake(pid: string, m: MediaItem, which: Which, mode: Mode, amount: number, onProgress?: (p: number) => void) {
  const out = bgFile(pid, m.id, which, mode);
  const tmp = out.replace(/\.(mp4|webm)$/, '.tmp.$1');
  const { w, h } = sizeFor(m, which === 'proxy' ? 720 : which === 'edit' ? 1080 : Math.min(m.width, m.height));
  const src = await inputFor(pid, m, which);
  const fg = `[0:v]scale=${w}:${h}:flags=lanczos,format=yuv420p`;
  const mask = `[1:v]scale=${w}:${h}:flags=bicubic,format=gray[m]`;
  let graph: string;
  if (mode === 'blur') {
    // desenfoque barato: a un cuarto de resolución y de vuelta
    const sigma = (4 + amount * 22).toFixed(1);
    graph = `${fg},split[a][b];[b]scale=${even(w / 4)}:${even(h / 4)},gblur=sigma=${sigma},scale=${w}:${h}:flags=bicubic[bg];${mask};[a][m]alphamerge[p];[bg][p]overlay=shortest=1,format=yuv420p[v]`;
  } else {
    graph = `${fg}[a];${mask};[a][m]alphamerge,format=yuva420p[v]`;
  }
  const gop = which === 'proxy' ? ['-r', '30', '-g', '15'] : ['-g', '6'];
  let video: string[];
  if (mode === 'remove') {
    video = ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', which === 'proxy' ? '34' : '24', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1', '-auto-alt-ref', '0'];
  } else if (await hasNvenc()) {
    video = ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', which === 'proxy' ? '27' : '18', '-b:v', '0', ...(which === 'proxy' ? [] : ['-bf', '0'])];
  } else {
    video = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', which === 'proxy' ? '26' : '17', ...(which === 'proxy' ? [] : ['-bf', '0'])];
  }
  const audio = mode === 'remove' ? ['-c:a', 'libopus', '-b:a', '160k'] : ['-c:a', 'aac', '-b:a', which === 'proxy' ? '128k' : '192k', '-movflags', '+faststart'];
  await run(
    ['-y', '-i', src, '-i', maskFile(pid, m.id), '-filter_complex', graph, '-map', '[v]', '-map', '0:a?', ...video, ...gop, ...audio, '-progress', 'pipe:1', '-nostats', tmp],
    (line) => {
      const mt = /^out_time_ms=(\d+)/.exec(line);
      if (mt && m.duration > 0) onProgress?.(Math.min(1, Number(mt[1]) / 1e6 / m.duration));
    },
  );
  fs.renameSync(tmp, out);
}

// un trabajo a la vez; si el usuario cambia de idea a mitad, gana la última petición
let queue: Promise<unknown> = Promise.resolve();
const latest = new Map<string, number>();
let seq = 0;

/** Activa (blur/remove) o quita (null) el fondo con IA de un medio de video. */
export function applyBg(pid: string, mid: string, mode: Mode | null, amount = 0.6) {
  const m = media(pid, mid);
  if (!m || m.kind !== 'video') throw new Error('El fondo con IA solo funciona con videos');
  const token = ++seq;
  latest.set(mid, token);
  if (!mode) {
    removeBaked(pid, mid);
    update(pid, mid, { bg: undefined, proxyUrl: baseProxyUrl(pid, m) });
    return Promise.resolve();
  }
  amount = Math.max(0, Math.min(1, amount));
  update(pid, mid, { bg: { mode, amount, status: 'processing', progress: 0 } });
  const job = queue.then(async () => {
    const stale = () => latest.get(mid) !== token;
    if (stale()) return;
    if (!(await bgAvailable())) throw new Error('Falta el modelo de segmentación (npm run setup:fondo)');
    let last = 0;
    const report = (p: number) => {
      if (p - last < 0.03 && p < 1) return;
      last = p;
      if (!stale()) update(pid, mid, { bg: { mode, amount, status: 'processing', progress: Math.round(p * 100) / 100 } });
    };
    try {
      const cur = media(pid, mid)!;
      const total = Math.max(1, Math.round(cur.duration * (cur.fps || 30)));
      // la máscara es la mitad del trabajo la primera vez; después ya está guardada
      const share = fs.existsSync(maskFile(pid, mid)) ? 0 : 0.5;
      await makeMask(pid, cur, (n) => report(share * Math.min(1, n / total)));
      if (stale()) return;
      removeBaked(pid, mid);
      await bake(pid, cur, 'proxy', mode, amount, (p) => report(share + (1 - share) * 0.4 * p));
      if (stale()) return;
      update(pid, mid, { proxyUrl: `${fileUrl(pid, 'media', mid, `proxy_bg.${ext(mode)}`)}?v=${Date.now().toString(36)}` });
      await bake(pid, cur, 'edit', mode, amount, (p) => report(share + (1 - share) * (0.4 + 0.6 * p)));
      if (stale()) return;
      update(pid, mid, { bg: { mode, amount, status: 'ready' } });
    } catch (e) {
      if (stale()) return;
      const cur = media(pid, mid);
      update(pid, mid, { bg: { mode, amount, status: 'error', error: e instanceof Error ? e.message : String(e) }, proxyUrl: cur ? baseProxyUrl(pid, cur) : undefined });
      throw e;
    }
  });
  queue = job.catch(() => undefined);
  return job;
}

/** Vuelve a hornear con la misma configuración (p. ej. después de cambiar el LUT). */
export function refreshBg(pid: string, mid: string) {
  const m = media(pid, mid);
  if (!m?.bg) return Promise.resolve();
  return applyBg(pid, mid, m.bg.mode, m.bg.amount);
}

/** Archivo que debe servirse como fuente si el medio tiene el fondo tratado. */
export function bgSource(pid: string, m: MediaItem, quality: 'edit' | 'original'): string | null {
  if (m.bg?.status !== 'ready') return null;
  const f = bgFile(pid, m.id, quality === 'edit' ? 'edit' : 'full', m.bg.mode);
  return fs.existsSync(f) ? f : null;
}

/** Para exportar en 4K: versión a resolución completa (se crea una vez). */
export async function ensureFullBg(pid: string, m: MediaItem) {
  if (m.bg?.status !== 'ready' || fs.existsSync(bgFile(pid, m.id, 'full', m.bg.mode))) return;
  await bake(pid, m, 'full', m.bg.mode, m.bg.amount);
}
