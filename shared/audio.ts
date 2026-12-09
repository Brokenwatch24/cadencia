// Herramientas de mezcla deterministas: normalizar (LUFS), ducking de música bajo la voz y golpes del ritmo.
import type { Op } from './ops';
import { clipEnd } from './ops';
import { timelineWords } from './transcript';
import type { Clip, Keyframe, MediaItem, Project } from './types';

export const dbToGain = (db: number) => Math.pow(10, db / 20);
export const gainToDb = (g: number) => 20 * Math.log10(Math.max(1e-4, g));

/** Pistas de música: pistas de audio llamadas «Música» o cuyos medios no tienen voz transcrita. */
export function isMusicClip(p: Project, c: Clip) {
  if (c.kind !== 'audio') return false;
  const t = p.tracks.find((x) => x.id === c.trackId);
  const name = t?.name.toLowerCase() ?? '';
  if (name.startsWith('música') || name.startsWith('music')) return true;
  if (name.startsWith('sfx') || name.startsWith('voz')) return false;
  const m = p.media.find((x) => x.id === c.mediaId);
  if (m?.gen) return m.gen.kind === 'music';
  return m?.kind === 'audio' && !(m.transcript?.length);
}

const hasSound = (p: Project, c: Clip) => {
  const m = p.media.find((x) => x.id === c.mediaId);
  return !!m?.hasAudio && (c.kind === 'video' || c.kind === 'audio');
};

/**
 * Ganancia (dB) para que cada clip suene a su objetivo de sonoridad: la voz a `target` LUFS
 * y la música unos dB por debajo si hay voz (si no hay voz, la música va al objetivo).
 */
export function normalizeOps(p: Project, target = -14, musicBelow = 8): { ops: Op[]; missing: string[] } {
  const withVoice = timelineWords(p).length > 0;
  const groups = new Map<number, string[]>();
  const missing = new Set<string>();
  for (const c of p.clips) {
    if (!hasSound(p, c)) continue;
    const m = p.media.find((x) => x.id === c.mediaId)!;
    if (m.loudness == null || !isFinite(m.loudness)) {
      missing.add(m.name);
      continue;
    }
    const goal = isMusicClip(p, c) && withVoice ? target - musicBelow : target;
    // ±18 dB como máximo, en pasos de 0,1 dB
    const gain = Math.round(Math.max(-18, Math.min(18, goal - m.loudness)) * 10) / 10;
    groups.set(gain, [...(groups.get(gain) ?? []), c.id]);
  }
  const ops: Op[] = [...groups].map(([gain, ids]) => ({ op: 'updateClips', ids, patch: { gain } }));
  return { ops, missing: [...missing] };
}

/** Tramos (fotogramas del timeline) en los que se oye voz. */
export function speechSpans(p: Project, joinGap = 0.5): [number, number][] {
  const out: [number, number][] = [];
  for (const w of timelineWords(p)) {
    const a = Math.round(w.s * p.fps);
    const b = Math.round(w.e * p.fps);
    const last = out.at(-1);
    if (last && a - last[1] <= joinGap * p.fps) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/**
 * Ducking: baja la música `amount` dB mientras hay voz, con rampas suaves.
 * Reemplaza los keyframes de volumen de los clips de música.
 */
export function duckOps(p: Project, amount = -12, attack = 6, release = 12): Op[] {
  const spans = speechSpans(p);
  const ops: Op[] = [];
  const low = dbToGain(amount);
  for (const c of p.clips.filter((x) => isMusicClip(p, x))) {
    const a0 = c.start;
    const a1 = clipEnd(c);
    const base = c.volume;
    const kfs: Keyframe[] = [];
    const push = (f: number, v: number) => {
      // los puntos fuera del clip se pegan a sus bordes
      const lf = Math.max(0, Math.min(c.dur, Math.round(f - a0)));
      const last = kfs.at(-1);
      if (last && lf <= last.f) {
        // rampas que se pisan: nos quedamos con el valor más bajo
        last.v = Math.min(last.v, v);
        return;
      }
      kfs.push({ f: lf, v, ease: 'smooth' });
    };
    for (const [s, e] of spans) {
      if (e < a0 || s > a1) continue;
      push(Math.max(a0, s - attack), base);
      push(s, base * low);
      push(e, base * low);
      push(Math.min(a1, e + release), base);
    }
    // limpia mesetas redundantes
    const clean = kfs.filter((k, i) => !(i > 0 && i < kfs.length - 1 && kfs[i - 1].v === k.v && kfs[i + 1].v === k.v));
    ops.push({ op: 'setKeyframes', id: c.id, prop: 'volume', keyframes: clean.length > 1 ? clean : [] });
  }
  return ops;
}

/** Golpes del ritmo de los clips de audio, en fotogramas del timeline. */
export function timelineBeats(p: Project): { f: number; strong: boolean; clip: string }[] {
  const out: { f: number; strong: boolean; clip: string }[] = [];
  for (const c of p.clips) {
    if (c.kind !== 'audio' && c.kind !== 'video') continue;
    const m: MediaItem | undefined = p.media.find((x) => x.id === c.mediaId);
    if (!m?.beats?.length) continue;
    m.beats.forEach((sec, i) => {
      const f = c.start + (sec * p.fps - c.in) / c.speed;
      if (f < c.start || f > clipEnd(c)) return;
      out.push({ f: Math.round(f), strong: i % 4 === (m.downbeat ?? 0) % 4, clip: c.id });
    });
  }
  return out.sort((a, b) => a.f - b.f);
}
