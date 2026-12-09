// Multicámara: sincroniza varias cámaras por su audio (correlación cruzada de la envolvente de
// energía) y crea un grupo de ángulos con cortes. Los cortes se pueden hacer a mano (teclas 1-9)
// o automáticos: en cada momento se ve la cámara cuyo micrófono suena más fuerte.
import { clipEnd, type Op } from '../shared/ops';
import type { Clip, Multicam } from '../shared/types';
import { decodeMono } from './audio';
import { store } from './store';

type Ctx = { author: 'user' | 'claude'; runId?: string };

const RATE = 2000; // Hz al decodificar: basta para la envolvente de la voz
const ENV_HZ = 100; // muestras por segundo de la envolvente (10 ms)

const envCache = new Map<string, Float32Array>();

/** Energía (log) cada 10 ms. */
async function envelope(file: string) {
  const hit = envCache.get(file);
  if (hit) return hit;
  const x = await decodeMono(file, RATE);
  const hop = RATE / ENV_HZ;
  const n = Math.floor(x.length / hop);
  const e = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let acc = 0;
    for (let j = 0; j < hop; j++) acc += x[i * hop + j] ** 2;
    e[i] = Math.log10(1e-7 + acc / hop);
  }
  envCache.set(file, e);
  return e;
}

/** Inicios de sonido: subidas de energía (más robusto que la energía cruda entre micrófonos distintos). */
function onsets(e: Float32Array) {
  const o = new Float32Array(e.length);
  for (let i = 1; i < e.length; i++) o[i] = Math.max(0, e[i] - e[i - 1]);
  let mean = 0;
  for (const v of o) mean += v;
  mean /= Math.max(1, o.length);
  for (let i = 0; i < o.length; i++) o[i] -= mean;
  return o;
}

function fft(re: Float64Array, im: Float64Array, inv = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inv ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k];
        const ai = im[i + k];
        const br = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const bi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ar + br;
        im[i + k] = ai + bi;
        re[i + k + len / 2] = ar - br;
        im[i + k + len / 2] = ai - bi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
  if (inv) for (let i = 0; i < n; i++) (re[i] /= n), (im[i] /= n);
}

/**
 * Desfase τ (segundos) tal que un sonido en el segundo t de `a` está en t − τ de `b`.
 * Devuelve también la confianza (pico frente al segundo mejor pico lejano).
 */
function bestLag(a: Float32Array, b: Float32Array) {
  let n = 1;
  while (n < a.length + b.length) n <<= 1;
  const ar = new Float64Array(n);
  const ai = new Float64Array(n);
  const br = new Float64Array(n);
  const bi = new Float64Array(n);
  ar.set(a);
  br.set(b);
  fft(ar, ai);
  fft(br, bi);
  // A · conj(B) → correlación c[τ] = Σ a[t] b[t − τ]
  for (let i = 0; i < n; i++) {
    const r = ar[i] * br[i] + ai[i] * bi[i];
    const im = ai[i] * br[i] - ar[i] * bi[i];
    ar[i] = r;
    ai[i] = im;
  }
  fft(ar, ai, true);
  let best = 0;
  let bestV = -Infinity;
  for (let i = 0; i < n; i++) {
    if (ar[i] > bestV) {
      bestV = ar[i];
      best = i;
    }
  }
  let second = -Infinity;
  for (let i = 0; i < n; i++) {
    const d = Math.min(Math.abs(i - best), n - Math.abs(i - best));
    if (d > ENV_HZ / 2 && ar[i] > second) second = ar[i];
  }
  const lag = best > n / 2 ? best - n : best;
  return { tau: lag / ENV_HZ, confidence: second > 0 ? bestV / second : 10 };
}

/**
 * Sincroniza los clips por su audio. El de referencia (el más largo) no se mueve; cada uno de los
 * demás pasa a su propia pista y se coloca donde suena lo mismo. Con `group`, crea la multicámara.
 */
export async function syncClips(pid: string, clipIds: string[], group = true, ctx: Ctx = { author: 'user' }) {
  let p = store.get(pid).project;
  const clips = clipIds.map((id) => p.clips.find((c) => c.id === id)).filter((c): c is Clip => !!c && (c.kind === 'video' || c.kind === 'audio') && !!c.mediaId);
  if (clips.length < 2) throw new Error('Selecciona al menos dos clips con sonido (uno por cámara)');
  for (const c of clips) {
    const m = p.media.find((x) => x.id === c.mediaId);
    if (!m?.hasAudio) throw new Error(`«${m?.name ?? c.label}» no tiene audio: no se puede sincronizar`);
    if (Math.abs(c.speed - 1) > 1e-3) throw new Error('Para sincronizar, los clips deben ir a velocidad normal');
  }
  const ref = [...clips].sort((a, b) => b.dur - a.dur)[0];
  const others = clips.filter((c) => c !== ref);
  const refMedia = p.media.find((x) => x.id === ref.mediaId)!;
  const refEnv = onsets(await envelope(refMedia.path));
  const results: { clipId: string; offset: number; confidence: number }[] = [];
  const placed: { c: Clip; start: number; in: number; dur: number }[] = [];
  for (const o of others) {
    const m = p.media.find((x) => x.id === o.mediaId)!;
    const { tau, confidence } = bestLag(refEnv, onsets(await envelope(m.path)));
    // o.start = o.in − ref.in + ref.start + τ·fps
    let start = Math.round(o.in - ref.in + ref.start + tau * p.fps);
    let inF = o.in;
    let dur = o.dur;
    if (start < 0) {
      inF -= start;
      dur += start;
      start = 0;
    }
    if (dur < 1) throw new Error(`«${m.name}» no coincide en el tiempo con la cámara principal`);
    placed.push({ c: o, start, in: inF, dur });
    results.push({ clipId: o.id, offset: tau, confidence: Math.round(confidence * 100) / 100 });
  }

  // cada ángulo en su propia pista (se crean las que falten)
  p = store.get(pid).project;
  const ops: Op[] = [];
  const usedTracks = new Set([ref.trackId]);
  for (const pl of placed) {
    p = store.get(pid).project;
    let trackId = pl.c.trackId;
    const busy = (tid: string) => usedTracks.has(tid) || p.clips.some((x) => x.trackId === tid && !clips.includes(x) && x.start < pl.start + pl.dur && clipEnd(x) > pl.start);
    if (busy(trackId)) {
      const kind = pl.c.kind === 'audio' ? 'audio' : 'video';
      const free = p.tracks.find((t) => t.kind === kind && !t.locked && !busy(t.id));
      if (free) trackId = free.id;
      else {
        const before = new Set(p.tracks.map((t) => t.id));
        store.apply(pid, [{ op: 'addTrack', kind, name: kind === 'video' ? `Cámara ${usedTracks.size + 1}` : `Mic ${usedTracks.size + 1}` }], ctx);
        trackId = store.get(pid).project.tracks.find((t) => !before.has(t.id))!.id;
      }
    }
    usedTracks.add(trackId);
    ops.push({ op: 'updateClips', ids: [pl.c.id], patch: { trackId, start: pl.start, in: pl.in, dur: pl.dur } });
  }
  store.apply(pid, ops, ctx, `Sincronizar ${clips.length} cámaras`);

  let multicam: Multicam | undefined;
  if (group) {
    p = store.get(pid).project;
    const angleTracks = [ref, ...others]
      .map((c) => p.clips.find((x) => x.id === c.id)!)
      .filter((c) => c.kind === 'video')
      .map((c) => c.trackId);
    if (angleTracks.length >= 2) {
      multicam = { trackIds: [...new Set(angleTracks)], cuts: [{ f: 0, trackId: angleTracks[0] }] };
      const mute: Op[] = multicam.trackIds.slice(1).map((id) => ({ op: 'updateTrack', id, patch: { muted: true } }));
      store.apply(pid, [{ op: 'setMulticam', multicam }, ...mute], ctx, 'Crear multicámara');
    }
  }
  return { reference: ref.id, results, multicam };
}

/**
 * Cortes automáticos: en cada tramo se ve la cámara cuyo propio audio suena más fuerte
 * (ideal para podcasts con un micrófono por persona). Planos de al menos `minShot` segundos.
 */
export async function autoCuts(pid: string, minShot = 2, ctx: Ctx = { author: 'user' }) {
  const p = store.get(pid).project;
  const mc = p.multicam;
  if (!mc || mc.trackIds.length < 2) throw new Error('Primero crea la multicámara');
  const end = Math.max(...p.clips.filter((c) => mc.trackIds.includes(c.trackId)).map(clipEnd));
  const win = Math.round(p.fps / 2); // ventanas de medio segundo
  const nWin = Math.ceil(end / win);
  const level: number[][] = [];
  for (const tid of mc.trackIds) {
    const row = new Array(nWin).fill(-Infinity);
    for (const c of p.clips.filter((x) => x.trackId === tid && x.mediaId)) {
      const m = p.media.find((x) => x.id === c.mediaId);
      if (!m?.hasAudio) continue;
      const e = await envelope(m.path);
      for (let w = Math.floor(c.start / win); w < Math.min(nWin, Math.ceil(clipEnd(c) / win)); w++) {
        const f0 = Math.max(c.start, w * win);
        const f1 = Math.min(clipEnd(c), (w + 1) * win);
        if (f1 <= f0) continue;
        const s0 = Math.floor(((c.in + (f0 - c.start) * c.speed) / p.fps) * ENV_HZ);
        const s1 = Math.ceil(((c.in + (f1 - c.start) * c.speed) / p.fps) * ENV_HZ);
        let acc = 0;
        let k = 0;
        for (let i = s0; i < Math.min(e.length, s1); i++, k++) acc += 10 ** e[i];
        if (k) row[w] = Math.log10(acc / k + 1e-9);
      }
    }
    // cada micrófono comparado con su propio nivel típico (distintas ganancias)
    const vals = row.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
    const med = vals[Math.floor(vals.length / 2)] ?? 0;
    level.push(row.map((v) => v - med));
  }
  const pick: number[] = [];
  for (let w = 0; w < nWin; w++) {
    let best = 0;
    for (let a = 1; a < level.length; a++) if (level[a][w] > level[best][w]) best = a;
    pick.push(Number.isFinite(level[best][w]) ? best : (pick[w - 1] ?? 0));
  }
  // planos mínimos: un cambio solo se acepta si el nuevo ángulo se mantiene minShot segundos
  const minW = Math.max(1, Math.round((minShot * p.fps) / win));
  const cuts: { f: number; trackId: string }[] = [{ f: 0, trackId: mc.trackIds[pick[0] ?? 0] }];
  let cur = pick[0] ?? 0;
  for (let w = 1; w < nWin; w++) {
    if (pick[w] === cur) continue;
    let hold = 0;
    for (let j = w; j < nWin && pick[j] === pick[w]; j++) hold++;
    if (hold < minW) continue;
    if (w * win - cuts[cuts.length - 1].f < minShot * p.fps) continue;
    cur = pick[w];
    cuts.push({ f: w * win, trackId: mc.trackIds[cur] });
  }
  store.apply(pid, [{ op: 'setMulticam', multicam: { trackIds: mc.trackIds, cuts } }], ctx, `Cortes automáticos (${cuts.length - 1})`);
  return { cuts: cuts.length - 1 };
}
