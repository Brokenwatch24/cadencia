// Análisis y procesado de audio con FFmpeg: sonoridad (LUFS), golpes del ritmo y voz limpia.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { MediaItem } from '../shared/types';
import { mediaDir } from './config';
import { run } from './media';
import { store } from './store';

const update = (pid: string, id: string, patch: Partial<MediaItem>) => store.apply(pid, [{ op: 'updateMedia', id, patch }], { author: 'user' });
const media = (pid: string, mid: string) => {
  const m = store.get(pid).project.media.find((x) => x.id === mid);
  if (!m) throw new Error('Medio no encontrado');
  return m;
};

/** Sonoridad integrada (EBU R128) en LUFS. */
export function measureLoudness(file: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], { windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', () => {
      const m = err.match(/"input_i"\s*:\s*"(-?[\d.]+|-inf)"/);
      if (!m) return reject(new Error('No se pudo medir el volumen'));
      resolve(m[1] === '-inf' ? -70 : Number(m[1]));
    });
  });
}

export async function analyzeLoudness(pid: string, mid: string) {
  const m = media(pid, mid);
  if (!m.hasAudio) return;
  const lufs = await measureLoudness(m.path);
  update(pid, mid, { loudness: Math.round(lufs * 10) / 10 });
}

/** Decodifica a mono PCM (float) a `rate` Hz. */
export function decodeMono(file: string, rate: number): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(rate), '-f', 'f32le', 'pipe:1'], { windowsHide: true });
    const chunks: Buffer[] = [];
    p.stdout.on('data', (c: Buffer) => chunks.push(c));
    p.on('error', reject);
    p.on('close', (code) => {
      if (code !== 0) return reject(new Error('No se pudo leer el audio'));
      const b = Buffer.concat(chunks);
      const out = new Float32Array(Math.floor(b.length / 4));
      for (let i = 0; i < out.length; i++) out[i] = b.readFloatLE(i * 4);
      resolve(out);
    });
  });
}

/**
 * Detección de ritmo: envolvente de ataques (flujo de energía en 3 bandas), tempo por autocorrelación
 * (70–180 BPM, preferencia suave por ~120) y rejilla de golpes ajustada a los picos reales.
 */
export function detectBeats(x: Float32Array, rate: number): { beats: number[]; bpm: number; downbeat: number } {
  const hop = 256;
  const win = 1024;
  const n = Math.floor((x.length - win) / hop);
  if (n < 50) return { beats: [], bpm: 0, downbeat: 0 };
  // filtros sencillos de un polo para separar graves / medios / agudos
  const lowA = Math.exp((-2 * Math.PI * 150) / rate);
  const highA = Math.exp((-2 * Math.PI * 2500) / rate);
  const low = new Float32Array(x.length);
  const lowmid = new Float32Array(x.length);
  let l = 0;
  let lm = 0;
  for (let i = 0; i < x.length; i++) {
    l = (1 - lowA) * x[i] + lowA * l;
    lm = (1 - highA) * x[i] + highA * lm;
    low[i] = l;
    lowmid[i] = lm;
  }
  const env = new Float32Array(n);
  const prev = [0, 0, 0];
  for (let k = 0; k < n; k++) {
    const e = [0, 0, 0];
    for (let i = k * hop; i < k * hop + win; i++) {
      const b0 = low[i];
      const b1 = lowmid[i] - low[i];
      const b2 = x[i] - lowmid[i];
      e[0] += b0 * b0;
      e[1] += b1 * b1;
      e[2] += b2 * b2;
    }
    let flux = 0;
    for (let b = 0; b < 3; b++) {
      const v = Math.log1p(1000 * e[b]);
      flux += Math.max(0, v - prev[b]) * (b === 0 ? 1.4 : 1);
      prev[b] = v;
    }
    env[k] = flux;
  }
  // quitar la media móvil (umbral adaptativo)
  const fr = rate / hop; // envolventes por segundo
  const W = Math.round(fr * 0.5);
  const onset = new Float32Array(n);
  let acc = 0;
  for (let k = 0; k < n; k++) {
    acc += env[k] - (k - W * 2 >= 0 ? env[k - W * 2] : 0);
    const mean = acc / Math.min(k + 1, W * 2);
    onset[k] = Math.max(0, env[k] - mean);
  }
  // envolvente suavizada para el tempo y la fase (tolera periodos no enteros)
  const sm = new Float32Array(n);
  const K = [0.25, 0.6, 1, 0.6, 0.25];
  for (let k = 0; k < n; k++) {
    let v = 0;
    for (let j = -2; j <= 2; j++) v += (onset[k + j] ?? 0) * K[j + 2];
    sm[k] = v;
  }
  // tempo
  const minLag = Math.round((60 / 180) * fr);
  const maxLag = Math.round((60 / 70) * fr);
  let bestLag = minLag;
  let best = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    for (let k = lag; k < n; k++) s += sm[k] * sm[k - lag];
    s /= n - lag;
    const bpm = (60 * fr) / lag;
    const pref = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 0.9, 2));
    if (s * pref > best) (best = s * pref), (bestLag = lag);
  }
  // refinar el periodo con precisión de subpaso
  let period = bestLag;
  {
    const score = (P: number) => {
      let s = 0;
      for (let ph = 0; ph < P; ph += 1) {
        let t = 0;
        for (let k = ph; k < n; k += P) t += sm[Math.round(k)] ?? 0;
        s = Math.max(s, t);
      }
      return s;
    };
    let bs = score(period);
    for (let P = bestLag - 1; P <= bestLag + 1; P += 0.05) {
      const sc = score(P);
      if (sc > bs) (bs = sc), (period = P);
    }
  }
  // fase: la que más ataques recoge
  let phase = 0;
  let bestPh = -1;
  for (let ph = 0; ph < period; ph += 0.5) {
    let t = 0;
    for (let k = ph; k < n; k += period) t += sm[Math.round(k)] ?? 0;
    if (t > bestPh) (bestPh = t), (phase = ph);
  }
  // seguir la rejilla dejando que cada golpe se acomode al pico cercano (±8 % del periodo)
  const beats: number[] = [];
  const tol = Math.max(1, Math.round(period * 0.08));
  for (let k = phase; k < n; k += period) {
    const c = Math.round(k);
    let bk = c;
    for (let j = c - tol; j <= c + tol; j++) if (j >= 0 && j < n && onset[j] > onset[bk]) bk = j;
    const sec = (bk * hop + win / 2) / rate + 0.0135; // compensa el retardo de la ventana
    if (!beats.length || sec - beats.at(-1)! > (period / fr) * 0.5) beats.push(Math.round(sec * 1000) / 1000);
  }
  // golpe fuerte: la fase (de 4) con más energía en graves
  const bass = [0, 0, 0, 0];
  beats.forEach((b, i) => {
    const k = Math.round((b * rate - win / 2) / hop);
    bass[i % 4] += env[k] ?? 0;
  });
  const downbeat = bass.indexOf(Math.max(...bass));
  return { beats, bpm: Math.round(((60 * fr) / period) * 10) / 10, downbeat };
}

export async function analyzeBeats(pid: string, mid: string) {
  const m = media(pid, mid);
  if (!m.hasAudio) throw new Error('Este medio no tiene sonido');
  update(pid, mid, { beatStatus: 'processing' });
  try {
    const rate = 22050;
    const r = detectBeats(await decodeMono(m.path, rate), rate);
    update(pid, mid, { beats: r.beats, bpm: r.bpm, downbeat: r.downbeat, beatStatus: 'ready' });
    return r;
  } catch (e) {
    update(pid, mid, { beatStatus: 'error' });
    throw e;
  }
}

/** Voz limpia: quita graves de fondo, reduce ruido, suaviza las eses y compacta un poco la dinámica. */
export async function cleanVoice(pid: string, mid: string, on = true) {
  const m = media(pid, mid);
  if (!m.hasAudio) throw new Error('Este medio no tiene sonido');
  const out = path.join(mediaDir(pid, mid), 'clean.m4a');
  if (!on) return update(pid, mid, { clean: { status: fs.existsSync(out) ? 'ready' : 'error', on: false } });
  if (fs.existsSync(out)) return update(pid, mid, { clean: { status: 'ready', on: true } });
  update(pid, mid, { clean: { status: 'processing', on: true } });
  try {
    await run([
      '-y', '-i', m.path, '-vn',
      '-af', 'highpass=f=80,afftdn=nr=14:nf=-30:tn=1,deesser=i=0.4,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=150:makeup=2,alimiter=limit=0.95',
      '-c:a', 'aac', '-b:a', '192k', out,
    ]);
    update(pid, mid, { clean: { status: 'ready', on: true } });
  } catch (e) {
    fs.rmSync(out, { force: true });
    update(pid, mid, { clean: { status: 'error', on: false } });
    throw e;
  }
}

/** Mide lo que falte de todos los medios del proyecto (sonoridad; ritmo solo en música). */
export async function analyzeMissing(pid: string) {
  for (const m of store.get(pid).project.media) {
    if (!m.hasAudio || m.status !== 'ready') continue;
    if (m.loudness == null) await analyzeLoudness(pid, m.id).catch(() => undefined);
    if (m.kind === 'audio' && !m.beats && m.beatStatus !== 'error') await analyzeBeats(pid, m.id).catch(() => undefined);
  }
}
