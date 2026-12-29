// Procesamiento local con FFmpeg: metadatos, proxies livianos, miniaturas, forma de onda,
// fotogramas para que Claude "vea" y detección de silencios.
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { uid } from '../shared/ops';
import type { MediaItem, Project } from '../shared/types';
import { fileUrl, mediaDir } from './config';
import { store } from './store';
import { transcribe, whisperAvailable } from './transcribe';

const pexec = promisify(execFile);

const VIDEO_EXT = new Set(['.mp4', '.mov', '.mkv', '.m4v', '.webm', '.avi', '.mts', '.lrv']);
const AUDIO_EXT = new Set(['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.opus']);
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);

export const PEAKS_PER_SEC = 50;

let nvenc: boolean | null = null;
export async function hasNvenc() {
  if (nvenc !== null) return nvenc;
  try {
    // prueba real: codificar 1 fotograma con NVENC
    await pexec('ffmpeg', ['-hide_banner', '-f', 'lavfi', '-i', 'color=black:s=256x256:d=0.1', '-c:v', 'h264_nvenc', '-f', 'null', '-']);
    nvenc = true;
  } catch {
    nvenc = false;
  }
  return nvenc;
}

export async function probe(file: string) {
  const { stdout } = await pexec('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file], {
    maxBuffer: 10 * 1024 * 1024,
  });
  const j = JSON.parse(stdout);
  const v = j.streams.find((s: any) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1);
  const a = j.streams.find((s: any) => s.codec_type === 'audio');
  const [num, den] = String(v?.avg_frame_rate ?? '30/1').split('/').map(Number);
  let width = v?.width ?? 0;
  let height = v?.height ?? 0;
  const rot = Math.abs(Number(v?.side_data_list?.find((d: any) => d.rotation !== undefined)?.rotation ?? v?.tags?.rotate ?? 0));
  if (rot === 90 || rot === 270) [width, height] = [height, width];
  return {
    duration: Number(j.format?.duration ?? v?.duration ?? a?.duration ?? 0),
    width,
    height,
    fps: den ? num / den : 30,
    hasAudio: !!a,
    codec: v?.codec_name ?? a?.codec_name,
    colorTransfer: v?.color_transfer as string | undefined,
    alpha: hasAlpha(v),
  };
}

/** ¿El stream de video tiene transparencia? (PNG/ProRes 4444 por el formato de píxel; WebM VP8/VP9 por su etiqueta) */
function hasAlpha(v: any): boolean {
  if (!v) return false;
  const tags = Object.fromEntries(Object.entries(v.tags ?? {}).map(([k, x]) => [k.toLowerCase(), String(x)]));
  if (tags.alpha_mode === '1') return true;
  const pf = String(v.pix_fmt ?? '');
  return /^(rgba|bgra|argb|abgr|ya|yuva|gbrap|rgba64|bgra64)/.test(pf) || (v.codec_name === 'png' && pf === 'pal8');
}

/** decodificador que conserva la transparencia de WebM (el nativo de FFmpeg la descarta) */
const alphaDecoder = (codec?: string) => (codec === 'vp9' ? ['-c:v', 'libvpx-vp9'] : codec === 'vp8' ? ['-c:v', 'libvpx'] : []);

function kindOf(file: string): MediaItem['kind'] | null {
  const ext = path.extname(file).toLowerCase();
  if (VIDEO_EXT.has(ext)) return 'video';
  if (AUDIO_EXT.has(ext)) return 'audio';
  if (IMAGE_EXT.has(ext)) return 'image';
  return null;
}

/** Importa archivos al proyecto y procesa cada uno en segundo plano. */
export async function importFiles(pid: string, files: string[], extra?: Partial<MediaItem>) {
  const added: MediaItem[] = [];
  for (const file of files) {
    const kind = kindOf(file);
    if (!kind || !fs.existsSync(file)) continue;
    const item: MediaItem = {
      id: uid(),
      name: path.basename(file),
      path: file,
      kind,
      duration: 0,
      width: 0,
      height: 0,
      fps: 30,
      hasAudio: false,
      status: 'processing',
      progress: 0,
      transcriptStatus: 'none',
      ...extra,
    };
    store.apply(pid, [{ op: 'addMedia', media: item }], { author: 'user' });
    added.push(item);
  }
  // en serie para no saturar la GPU/CPU
  (async () => {
    for (const m of added) await processMedia(pid, m).catch((e) => fail(pid, m.id, e));
  })();
  return added;
}

function update(pid: string, id: string, patch: Partial<MediaItem>) {
  store.apply(pid, [{ op: 'updateMedia', id, patch }], { author: 'user' });
}

function fail(pid: string, id: string, e: unknown) {
  update(pid, id, { status: 'error', error: e instanceof Error ? e.message : String(e) });
}

async function processMedia(pid: string, m: MediaItem) {
  const dir = mediaDir(pid, m.id);
  fs.mkdirSync(dir, { recursive: true });
  const info = await probe(m.path);
  update(pid, m.id, {
    duration: m.kind === 'image' ? 4 : info.duration,
    width: info.width,
    height: info.height,
    fps: info.fps,
    hasAudio: info.hasAudio,
    codec: info.codec,
    ...(info.alpha ? { alpha: true } : {}),
  });
  m = { ...m, alpha: info.alpha || undefined, codec: info.codec };

  if (m.kind === 'image') {
    // con transparencia se queda en PNG; si no, JPG (más ligero)
    const out = path.join(dir, info.alpha ? 'image.png' : 'image.jpg');
    await run(['-y', '-i', m.path, '-vf', 'scale=min(1920\\,iw):-2', ...(info.alpha ? [] : ['-q:v', '3']), out]);
    fs.mkdirSync(path.join(dir, 'thumbs'), { recursive: true });
    await run(['-y', '-i', m.path, '-vf', 'scale=-2:96', path.join(dir, 'thumbs', '001.jpg')]);
    update(pid, m.id, {
      status: 'ready',
      progress: 1,
      proxyUrl: fileUrl(pid, 'media', m.id, info.alpha ? 'image.png' : 'image.jpg'),
      thumbs: { url: fileUrl(pid, 'media', m.id, 'thumbs'), count: 1, step: 4 },
    });
    return;
  }

  if (m.kind === 'video') {
    // con transparencia el proxy es WebM VP9 con alfa (el visor lo muestra transparente); si no, H.264
    const proxyName = info.alpha ? 'proxy.webm' : 'proxy.mp4';
    const onProgress = (p: number) => update(pid, m.id, { progress: p * 0.85 });
    if (info.alpha) await makeAlphaProxy(m.path, path.join(dir, proxyName), info.codec, info.duration, info.width >= info.height, onProgress);
    else await makeProxy(m.path, path.join(dir, proxyName), info.duration, info.width >= info.height, onProgress);
    const step = Math.max(1, info.duration / 80);
    const tdir = path.join(dir, 'thumbs');
    fs.mkdirSync(tdir, { recursive: true });
    await run(['-y', '-i', path.join(dir, proxyName), '-vf', `fps=1/${step.toFixed(3)},scale=-2:96`, '-q:v', '6', path.join(tdir, '%03d.jpg')]);
    const count = fs.readdirSync(tdir).filter((f) => f.endsWith('.jpg')).length;
    update(pid, m.id, {
      proxyUrl: fileUrl(pid, 'media', m.id, proxyName),
      thumbs: { url: fileUrl(pid, 'media', m.id, 'thumbs'), count, step },
    });
    // intermedio de edición para exportar rápido (unos segundos con la GPU); con transparencia se exporta del original
    if (!info.alpha) await ensureEditFile(pid, { ...m, width: info.width, height: info.height }).catch(() => undefined);
  } else {
    // audio: proxy en AAC para reproducción fluida
    await run(['-y', '-i', m.path, '-vn', '-c:a', 'aac', '-b:a', '160k', path.join(dir, 'proxy.m4a')]);
    update(pid, m.id, { proxyUrl: fileUrl(pid, 'media', m.id, 'proxy.m4a') });
  }

  if (info.hasAudio) {
    const peaks = await computePeaks(m.path);
    fs.writeFileSync(path.join(dir, 'peaks.json'), JSON.stringify(peaks));
    update(pid, m.id, { peaksUrl: fileUrl(pid, 'media', m.id, 'peaks.json') });
  }
  update(pid, m.id, { status: 'ready', progress: 1 });

  if (info.hasAudio) {
    const { analyzeLoudness, analyzeBeats } = await import('./audio');
    await analyzeLoudness(pid, m.id).catch(() => undefined);
    if (m.kind === 'audio') await analyzeBeats(pid, m.id).catch(() => undefined);
    // los medios derivados heredan la transcripción del original si el tiempo no cambia
    if (store.get(pid).project.media.find((x) => x.id === m.id)?.transcriptStatus !== 'ready') await transcribeMedia(pid, m.id);
  }
}

/** Transcribe un medio (si la transcripción local está instalada). */
export async function transcribeMedia(pid: string, mid: string) {
  const m = store.get(pid).project.media.find((x) => x.id === mid);
  if (!m || !m.hasAudio || m.transcriptStatus === 'processing') return;
  if (!(await whisperAvailable())) {
    update(pid, m.id, { transcriptStatus: 'unavailable' });
    return;
  }
  update(pid, m.id, { transcriptStatus: 'processing' });
  try {
    const words = await transcribe(m.path, mediaDir(pid, m.id));
    update(pid, m.id, { transcriptStatus: 'ready', transcript: words });
  } catch (e) {
    update(pid, m.id, { transcriptStatus: 'error' });
    store.toast(pid, 'error', `No se pudo transcribir ${m.name}: ${e instanceof Error ? e.message : e}`);
  }
}

/** Transcribe los medios con voz que quedaron sin transcripción (p. ej. se importaron antes de instalarla). */
export function transcribeMissing(pid: string) {
  const todo = store.get(pid).project.media.filter((m) => m.hasAudio && m.status === 'ready' && m.transcriptStatus !== 'ready' && m.transcriptStatus !== 'processing');
  for (const m of todo) void transcribeMedia(pid, m.id);
  return todo.length;
}

/**
 * Intermedio de edición: H.264 con el lado corto a 1080 px y un fotograma clave cada 6.
 * El render de Remotion salta por el video fotograma a fotograma; con los originales de cámara
 * (pocos fotogramas clave, 4K) cada salto cuesta más de un segundo. Con este archivo, milisegundos.
 */
export async function ensureEditFile(pid: string, m: MediaItem): Promise<string | null> {
  // el intermedio H.264 perdería la transparencia: esos medios se exportan desde el original
  if (m.kind !== 'video' || m.alpha) return null;
  const out = path.join(mediaDir(pid, m.id), 'edit.mp4');
  if (fs.existsSync(out)) return out;
  const tmp = out + '.tmp.mp4';
  const short = Math.min(m.width || 1080, m.height || 1080);
  const landscape = (m.width || 0) >= (m.height || 0);
  const scale = short > 1080 ? (landscape ? 'scale=-2:1080:flags=lanczos,' : 'scale=1080:-2:flags=lanczos,') : '';
  const video = (await hasNvenc())
    ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '18', '-b:v', '0']
    : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17'];
  await run(['-y', '-i', m.path, '-vf', `${scale}format=yuv420p`, ...video, '-g', '6', '-bf', '0', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', tmp]);
  fs.renameSync(tmp, out);
  return out;
}

/** Proxy con transparencia: WebM VP9 con alfa a 720 px (lo reproduce Chromium tal cual). */
async function makeAlphaProxy(src: string, out: string, codec: string | undefined, duration: number, landscape: boolean, onProgress: (p: number) => void) {
  const scale = landscape ? 'scale=-2:min(720\\,ih)' : 'scale=min(720\\,iw):-2';
  await run(
    [
      '-y', ...alphaDecoder(codec), '-i', src, '-vf', `${scale},format=yuva420p`, '-r', '30',
      '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '32', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1', '-auto-alt-ref', '0', '-g', '15',
      '-c:a', 'libopus', '-b:a', '128k', '-progress', 'pipe:1', '-nostats', out,
    ],
    (line) => {
      const mt = /^out_time_ms=(\d+)/.exec(line);
      if (mt && duration > 0) onProgress(Math.min(1, Number(mt[1]) / 1e6 / duration));
    },
  );
}

async function makeProxy(src: string, out: string, duration: number, landscape: boolean, onProgress: (p: number) => void) {
  // lado corto a 720 px, keyframe cada 0,5 s para que el scrub sea rápido
  const scale = landscape ? 'scale=-2:720' : 'scale=720:-2';
  const common = ['-y', '-i', src, '-vf', `${scale},format=yuv420p`, '-r', '30', '-g', '15', '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-movflags', '+faststart'];
  const enc = (await hasNvenc())
    ? ['-c:v', 'h264_nvenc', '-preset', 'p4', '-cq', '27', '-b:v', '0']
    : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26'];
  await run([...common, ...enc, '-progress', 'pipe:1', '-nostats', out], (line) => {
    const mt = /^out_time_ms=(\d+)/.exec(line);
    if (mt && duration > 0) onProgress(Math.min(1, Number(mt[1]) / 1e6 / duration));
  });
}

export function run(args: string[], onLine?: (l: string) => void, bin = 'ffmpeg'): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, ['-hide_banner', '-loglevel', 'error', ...args], { windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    if (onLine) {
      let buf = '';
      p.stdout.on('data', (d) => {
        buf += d;
        const lines = buf.split(/\r?\n/);
        buf = lines.pop()!;
        lines.forEach(onLine);
      });
    }
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.trim().split('\n').slice(-2).join(' ') || `ffmpeg salió con ${code}`))));
  });
}

/** Pico de amplitud cada 20 ms (0..1). */
function computePeaks(file: string): Promise<number[]> {
  return new Promise((resolve, reject) => {
    const rate = 8000;
    const win = rate / PEAKS_PER_SEC;
    const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(rate), '-f', 's16le', 'pipe:1'], {
      windowsHide: true,
    });
    const peaks: number[] = [];
    let max = 0;
    let n = 0;
    let carry: Buffer | null = null;
    p.stdout.on('data', (chunk: Buffer) => {
      let b = carry ? Buffer.concat([carry, chunk]) : chunk;
      const usable = b.length - (b.length % 2);
      carry = usable < b.length ? b.subarray(usable) : null;
      for (let i = 0; i < usable; i += 2) {
        const v = Math.abs(b.readInt16LE(i)) / 32768;
        if (v > max) max = v;
        if (++n >= win) {
          peaks.push(Math.round(max * 1000) / 1000);
          max = 0;
          n = 0;
        }
      }
    });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(peaks) : reject(new Error('No se pudo leer el audio'))));
  });
}

export function readPeaks(pid: string, mid: string): number[] {
  const f = path.join(mediaDir(pid, mid), 'peaks.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [];
}

// ---------- Utilidades de tiempo: timeline → fuente ----------

/** Clip de video visible más arriba en el fotograma f del timeline. */
export function visibleVideoAt(p: Project, f: number) {
  const order = p.tracks.filter((t) => t.kind === 'video' && !t.hidden).map((t) => t.id);
  for (const tid of order) {
    const c = p.clips.find((x) => x.trackId === tid && (x.kind === 'video' || x.kind === 'image') && x.start <= f && x.start + x.dur > f);
    if (c) return c;
  }
  return null;
}

/** Extrae un fotograma del timeline como JPEG (base64). */
export async function frameAt(p: Project, f: number, height = 360): Promise<string | null> {
  const c = visibleVideoAt(p, f);
  if (!c) return null;
  const m = p.media.find((x) => x.id === c.mediaId);
  if (!m) return null;
  const dir = mediaDir(p.id, m.id);
  const src = m.kind === 'image' ? m.path : fs.existsSync(path.join(dir, 'proxy.mp4')) ? path.join(dir, 'proxy.mp4') : m.path;
  const t = (c.in + (f - c.start) * c.speed) / p.fps;
  const out = path.join(dir, `frame-${uid(6)}.jpg`);
  const args = m.kind === 'image' ? ['-y', '-i', src] : ['-y', '-ss', t.toFixed(3), '-i', src];
  await run([...args, '-frames:v', '1', '-vf', `scale=-2:${height}`, '-q:v', '5', out]);
  const b64 = fs.readFileSync(out).toString('base64');
  fs.rmSync(out, { force: true });
  return b64;
}

/**
 * Silencios del timeline: combina los clips con audio (no silenciados) de las pistas indicadas
 * y devuelve tramos [start,end) en fotogramas donde todo está por debajo del umbral.
 */
export function findSilences(p: Project, opts: { minDur: number; thresholdDb: number; start?: number; end?: number; padding: number }) {
  const fps = p.fps;
  const total = p.clips.reduce((mx, c) => Math.max(mx, c.start + c.dur), 0);
  const from = opts.start ?? 0;
  const to = Math.min(opts.end ?? total, total);
  const thr = Math.pow(10, opts.thresholdDb / 20);
  const loud = new Uint8Array(Math.max(0, to - from));
  const covered = new Uint8Array(Math.max(0, to - from));
  const peaksCache = new Map<string, number[]>();
  const mutedTracks = new Set(p.tracks.filter((t) => t.muted || t.kind === 'text').map((t) => t.id));
  for (const c of p.clips) {
    if (!c.mediaId || c.muted || mutedTracks.has(c.trackId) || c.kind === 'image') continue;
    // la música no cuenta como "voz": solo pistas A1/V*
    const track = p.tracks.find((t) => t.id === c.trackId);
    if (track?.name.toLowerCase().includes('música')) continue;
    const m = p.media.find((x) => x.id === c.mediaId);
    if (!m?.hasAudio) continue;
    if (!peaksCache.has(m.id)) peaksCache.set(m.id, readPeaks(p.id, m.id));
    const peaks = peaksCache.get(m.id)!;
    for (let f = Math.max(c.start, from); f < Math.min(c.start + c.dur, to); f++) {
      covered[f - from] = 1;
      const t0 = (c.in + (f - c.start) * c.speed) / fps;
      const i0 = Math.floor(t0 * PEAKS_PER_SEC);
      const i1 = Math.ceil((t0 + c.speed / fps) * PEAKS_PER_SEC);
      let mx = 0;
      for (let i = i0; i <= i1 && i < peaks.length; i++) mx = Math.max(mx, peaks[i]);
      if (mx * c.volume >= thr) loud[f - from] = 1;
    }
  }
  const minF = Math.round(opts.minDur * fps);
  const pad = Math.round(opts.padding * fps);
  const out: { start: number; end: number }[] = [];
  let s = -1;
  for (let i = 0; i <= loud.length; i++) {
    const quiet = i < loud.length && covered[i] && !loud[i];
    if (quiet && s < 0) s = i;
    if (!quiet && s >= 0) {
      // se deja un margen para no comerse el inicio/final de las palabras
      const a = s === 0 ? s : s + pad;
      const b = i === loud.length ? i : i - pad;
      if (b - a >= minF) out.push({ start: from + a, end: from + b });
      s = -1;
    }
  }
  return out;
}
