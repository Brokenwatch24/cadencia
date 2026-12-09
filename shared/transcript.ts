import type { Project, Word } from './types';

export interface TimelineWord extends Word {
  clip: string;
}

/** Palabras que se oyen en el timeline, con tiempos del timeline en segundos. */
export function timelineWords(p: Project): TimelineWord[] {
  const fps = p.fps;
  const out: TimelineWord[] = [];
  const mutedTracks = new Set(p.tracks.filter((t) => t.muted).map((t) => t.id));
  for (const c of p.clips) {
    if (!c.mediaId || c.muted || mutedTracks.has(c.trackId)) continue;
    const m = p.media.find((x) => x.id === c.mediaId);
    if (!m?.transcript) continue;
    const srcA = c.in / fps;
    const srcB = (c.in + c.dur * c.speed) / fps;
    const map = (x: number) => (c.start + (x * fps - c.in) / c.speed) / fps;
    for (const w of m.transcript) {
      if (w.e <= srcA || w.s >= srcB) continue;
      out.push({ w: w.w, s: Math.max(c.start / fps, map(w.s)), e: Math.min((c.start + c.dur) / fps, map(w.e)), clip: c.id });
    }
  }
  return out.sort((a, b) => a.s - b.s);
}

/** Agrupa palabras en frases (por pausas o puntuación). */
export function toLines<T extends Word>(words: T[], gap = 0.6): T[][] {
  const lines: T[][] = [];
  let cur: T[] = [];
  for (const w of words) {
    const last = cur.at(-1);
    if (last && (w.s - last.e > gap || /[.?!…]$/.test(last.w) || cur.length >= 14)) {
      lines.push(cur);
      cur = [];
    }
    cur.push(w);
  }
  if (cur.length) lines.push(cur);
  return lines;
}
