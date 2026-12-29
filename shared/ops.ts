// Operaciones puras sobre el proyecto. Las usan la interfaz (vía API) y Claude (vía MCP).
// Cada operación recibe una copia del proyecto y devuelve una etiqueta legible para el historial.
import { graphicLabel } from './graphics';
import { nanoid } from 'nanoid';
import { splitKeyframes, baseValue } from './anim';
import type {
  Aspect,
  Author,
  Clip,
  ColorAdjust,
  Ease,
  KfProp,
  Keyframe,
  MediaItem,
  Multicam,
  Project,
  TextProps,
  Track,
  Transform,
  Transition,
  TransitionKind,
} from './types';
import type { CaptionChunk } from './styles';

export const uid = (n = 8) => nanoid(n);

export const DEFAULT_TRANSFORM: Transform = { scale: 1, x: 0, y: 0, rotation: 0, opacity: 1 };
export const DEFAULT_COLOR: ColorAdjust = { exposure: 0, contrast: 0, saturation: 0, temperature: 0 };

export const DEFAULT_TEXT: TextProps = {
  content: 'Texto',
  preset: 'title',
  size: 120,
  color: '#ffffff',
  highlightColor: '#f0a040',
  y: 0.3,
  anim: 'pop',
  weight: 800,
  uppercase: true,
};

export function newProject(name: string, aspect: Aspect): Project {
  const now = Date.now();
  return {
    id: uid(10),
    name,
    aspect,
    fps: 30,
    tracks: [
      { id: 'T1', kind: 'text', name: 'Textos', muted: false, hidden: false, locked: false },
      { id: 'V2', kind: 'video', name: 'V2', muted: false, hidden: false, locked: false },
      { id: 'V1', kind: 'video', name: 'V1', muted: false, hidden: false, locked: false },
      { id: 'A1', kind: 'audio', name: 'A1', muted: false, hidden: false, locked: false },
      { id: 'A2', kind: 'audio', name: 'Música', muted: false, hidden: false, locked: false },
    ],
    clips: [],
    media: [],
    markers: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function projectDuration(p: Project) {
  return p.clips.reduce((m, c) => Math.max(m, c.start + c.dur), 0);
}

export const clipEnd = (c: Clip) => c.start + c.dur;

function mediaFrames(p: Project, mediaId?: string) {
  const m = p.media.find((x) => x.id === mediaId);
  if (!m || m.kind === 'image') return Infinity;
  return Math.floor(m.duration * p.fps);
}

/** Fotogramas máximos que puede durar el clip según la fuente que le queda. */
export function maxDur(p: Project, c: Clip) {
  if (c.kind === 'text' || c.kind === 'image') return Infinity;
  return Math.floor((mediaFrames(p, c.mediaId) - c.in) / c.speed);
}

function getClip(p: Project, id: string) {
  const c = p.clips.find((x) => x.id === id);
  if (!c) throw new Error(`No existe el clip ${id}`);
  return c;
}

function getTrack(p: Project, id: string) {
  const t = p.tracks.find((x) => x.id === id);
  if (!t) throw new Error(`No existe la pista ${id}`);
  return t;
}

function makeClip(partial: Partial<Clip> & Pick<Clip, 'trackId' | 'kind' | 'start' | 'dur'>, author: Author): Clip {
  return {
    id: uid(),
    in: 0,
    speed: 1,
    volume: 1,
    muted: false,
    fadeIn: 0,
    fadeOut: 0,
    transform: { ...DEFAULT_TRANSFORM },
    color: { ...DEFAULT_COLOR },
    blur: 0,
    keyframes: {},
    author,
    ...partial,
  };
}

/** Divide un clip en el fotograma `at` del timeline. Devuelve el clip derecho. */
function splitClip(p: Project, c: Clip, at: number): Clip | null {
  if (at <= c.start || at >= clipEnd(c)) return null;
  const leftDur = at - c.start;
  const right: Clip = {
    ...structuredClone(c),
    id: uid(),
    start: at,
    dur: c.dur - leftDur,
    in: c.in + Math.round(leftDur * c.speed),
    fadeIn: 0,
    keyframes: {},
    transitionIn: null,
  };
  const leftKf: Clip['keyframes'] = {};
  for (const prop of Object.keys(c.keyframes) as KfProp[]) {
    const { left, right: r } = splitKeyframes(c.keyframes[prop], leftDur, baseValue(c, prop));
    if (left) leftKf[prop] = left;
    if (r) right.keyframes[prop] = r;
  }
  c.keyframes = leftKf;
  c.dur = leftDur;
  c.fadeOut = 0;
  p.clips.push(right);
  return right;
}

/** Libera el rango [start,end) en una pista recortando o quitando lo que haya (modo sobrescribir). */
function clearSpace(p: Project, trackId: string, start: number, end: number, except?: string | Set<string>) {
  const skip = typeof except === 'string' ? new Set([except]) : except ?? new Set<string>();
  for (const c of [...p.clips]) {
    if (c.trackId !== trackId || skip.has(c.id)) continue;
    if (clipEnd(c) <= start || c.start >= end) continue;
    if (c.start < start && clipEnd(c) > end) {
      const right = splitClip(p, c, end)!;
      c.dur = start - c.start;
      void right;
    } else if (c.start < start) {
      c.dur = start - c.start;
    } else if (clipEnd(c) > end) {
      const cut = end - c.start;
      c.in += Math.round(cut * c.speed);
      c.start = end;
      c.dur -= cut;
    } else {
      p.clips = p.clips.filter((x) => x.id !== c.id);
    }
  }
}

function markAuthor(c: Clip, author: Author, runId?: string) {
  c.author = author;
  if (author === 'claude' && runId) c.pendingRun = runId;
}

/** nombre de la pista de los fondos animados (debajo de los textos) */
export const BG_TRACK = 'Fondo';

/** Primera pista de texto sin nada entre `start` y `end` (sin contar la de fondos ni los subtítulos); si no hay, crea una arriba. */
function freeTextTrack(p: Project, start: number, end: number, ctx: OpContext): Track {
  const free = p.tracks.find(
    (t) => t.kind === 'text' && !t.locked && t.name !== BG_TRACK && t.name !== 'Subtítulos' && !p.clips.some((c) => c.trackId === t.id && c.start < end && clipEnd(c) > start),
  );
  if (free) return free;
  applyOp(p, { op: 'addTrack', kind: 'text' }, ctx);
  return p.tracks.find((t) => t.kind === 'text')!;
}

/** Pista «Fondo» (la crea debajo de las demás pistas de texto si no existe). */
function backgroundTrack(p: Project, ctx: OpContext): Track {
  const t = p.tracks.find((x) => x.kind === 'text' && x.name === BG_TRACK);
  if (t) return t;
  applyOp(p, { op: 'addTrack', kind: 'text', name: BG_TRACK, below: true }, ctx);
  return p.tracks.find((x) => x.kind === 'text' && x.name === BG_TRACK)!;
}

function deepMerge<T>(target: T, patch: any): T {
  for (const [k, v] of Object.entries(patch ?? {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && (target as any)[k] && typeof (target as any)[k] === 'object') {
      deepMerge((target as any)[k], v);
    } else if (v === null) {
      // null = quitar la propiedad (undefined no sobrevive al JSON)
      delete (target as any)[k];
    } else if (v !== undefined) {
      (target as any)[k] = v;
    }
  }
  return target;
}

// ---------------- Operaciones ----------------

export type Op =
  | { op: 'rename'; name: string }
  | { op: 'setAspect'; aspect: Aspect }
  | { op: 'addTrack'; kind: Track['kind']; name?: string; below?: boolean; above?: string }
  | { op: 'updateTrack'; id: string; patch: Partial<Omit<Track, 'id' | 'kind'>> }
  | { op: 'addMediaClip'; mediaId: string; trackId?: string; start?: number; sourceIn?: number; sourceOut?: number }
  | { op: 'addText'; start: number; dur: number; text?: Partial<TextProps>; trackId?: string }
  | { op: 'updateClips'; ids: string[]; patch: any }
  | { op: 'moveClip'; id: string; start: number; trackId?: string }
  | { op: 'moveClips'; moves: { id: string; start: number; trackId?: string }[] }
  | { op: 'pasteClips'; clips: Clip[]; at: number; insert?: boolean }
  | { op: 'setTransition'; id: string; transition: Transition | null }
  | { op: 'setCaptions'; chunks: CaptionChunk[]; text: Partial<TextProps> }
  | { op: 'setStyle'; styleId: string | null }
  | { op: 'addTemplate'; start: number; items: { at: number; dur: number; text: Partial<TextProps> }[]; name: string }
  | { op: 'setMulticam'; multicam: Multicam | null }
  | { op: 'multicamCut'; f: number; trackId: string }
  | { op: 'trimClip'; id: string; start?: number; end?: number }
  | { op: 'split'; at: number; ids?: string[] }
  | { op: 'deleteClips'; ids: string[]; ripple: boolean }
  | { op: 'deleteRanges'; ranges: { start: number; end: number }[]; trackIds?: string[] }
  | { op: 'setSpeed'; id: string; speed: number }
  | { op: 'setKeyframe'; id: string; prop: KfProp; f: number; v: number; ease?: Ease }
  | { op: 'removeKeyframe'; id: string; prop: KfProp; f: number }
  | { op: 'setKeyframes'; id: string; prop: KfProp; keyframes: Keyframe[] }
  | { op: 'closeGaps'; trackId: string }
  | { op: 'addMarker'; f: number; label: string }
  | { op: 'acceptRun'; runId: string }
  | {
      op: 'adoptVariant';
      tracks: Track[];
      clips: Clip[];
      markers: Project['markers'];
      styleId: string | null;
      multicam: Project['multicam'] | null;
      aspect: Aspect;
      media: MediaItem[];
    }
  | { op: 'addMedia'; media: MediaItem }
  | { op: 'updateMedia'; id: string; patch: Partial<MediaItem> };

export interface OpContext {
  author: Author;
  runId?: string;
}

/** Aplica la operación sobre `p` (mutándolo) y devuelve la etiqueta para el historial. */
export const TRANSITION_LABEL: Record<TransitionKind, string> = {
  crossfade: 'Fundido',
  black: 'A negro',
  white: 'A blanco',
  slide: 'Deslizar',
  push: 'Empujar',
  zoom: 'Zoom',
  blur: 'Desenfoque',
  wipe: 'Barrido',
};

export function applyOp(p: Project, o: Op, ctx: OpContext): string {
  const { author, runId } = ctx;
  switch (o.op) {
    case 'rename':
      p.name = o.name;
      return `Renombrar a «${o.name}»`;

    case 'setAspect':
      p.aspect = o.aspect;
      return `Formato ${o.aspect}`;

    case 'addTrack': {
      const n = p.tracks.filter((t) => t.kind === o.kind).length + 1;
      const prefix = o.kind === 'video' ? 'V' : o.kind === 'audio' ? 'A' : 'T';
      let id = `${prefix}${n}`;
      while (p.tracks.some((t) => t.id === id)) id = `${prefix}${uid(3)}`;
      const track: Track = { id, kind: o.kind, name: o.name ?? id, muted: false, hidden: false, locked: false };
      // video nuevo encima del resto de video; audio al final; `below` la pone debajo de las de su tipo;
      // `above` (id de pista) la pone justo encima de esa pista
      const anchor = o.above ? p.tracks.findIndex((t) => t.id === o.above) : -1;
      if (anchor >= 0) p.tracks.splice(anchor, 0, track);
      else if (o.kind === 'audio') p.tracks.push(track);
      else if (o.below) {
        const lastOfKind = p.tracks.map((t) => t.kind).lastIndexOf(o.kind);
        p.tracks.splice(lastOfKind < 0 ? 0 : lastOfKind + 1, 0, track);
      } else {
        const firstOfKind = p.tracks.findIndex((t) => t.kind === o.kind);
        p.tracks.splice(firstOfKind < 0 ? 0 : firstOfKind, 0, track);
      }
      return `Nueva pista ${track.name}`;
    }

    case 'updateTrack': {
      Object.assign(getTrack(p, o.id), o.patch);
      return `Pista ${o.id}`;
    }

    case 'addMediaClip': {
      const m = p.media.find((x) => x.id === o.mediaId);
      if (!m) throw new Error('Medio no encontrado');
      const kind = m.kind;
      const trackId =
        o.trackId ?? (kind === 'audio' ? p.tracks.find((t) => t.kind === 'audio')?.id : p.tracks.filter((t) => t.kind === 'video').at(-1)?.id);
      if (!trackId) throw new Error('No hay pista disponible');
      // sourceIn/sourceOut en SEGUNDOS del medio; nunca más allá de su duración
      const mediaEnd = Math.max(1, Math.round(m.duration * p.fps));
      const srcIn = kind === 'image' ? 0 : Math.min(mediaEnd - 1, Math.max(0, Math.round((o.sourceIn ?? 0) * p.fps)));
      const srcOut = kind === 'image' ? srcIn + p.fps * 4 : Math.min(mediaEnd, Math.round((o.sourceOut ?? m.duration) * p.fps));
      const dur = Math.max(1, srcOut - srcIn);
      const start = o.start ?? p.clips.filter((c) => c.trackId === trackId).reduce((mx, c) => Math.max(mx, clipEnd(c)), 0);
      clearSpace(p, trackId, start, start + dur);
      const c = makeClip({ trackId, kind, mediaId: m.id, start, dur, in: srcIn, label: m.name }, author);
      markAuthor(c, author, runId);
      p.clips.push(c);
      return `Agregar ${m.name}`;
    }

    case 'addText': {
      const text = { ...DEFAULT_TEXT, ...o.text };
      let trackId = o.trackId;
      if (!trackId && text.graphic) {
        // las infografías no pisan otros textos: el fondo va en su pista «Fondo», debajo de los textos;
        // el resto, en la primera pista de texto libre (o en una nueva)
        trackId = text.graphic.kind === 'background' ? backgroundTrack(p, ctx).id : freeTextTrack(p, o.start, o.start + o.dur, ctx).id;
      }
      trackId ??= p.tracks.find((t) => t.kind === 'text' && t.name !== BG_TRACK)?.id;
      if (!trackId) throw new Error('No hay pista de texto');
      clearSpace(p, trackId, o.start, o.start + o.dur);
      const c = makeClip({ trackId, kind: 'text', start: o.start, dur: Math.max(1, o.dur), text, label: graphicLabel(text) }, author);
      markAuthor(c, author, runId);
      p.clips.push(c);
      return text.graphic ? graphicLabel(text) : `Texto «${text.content.slice(0, 24)}»`;
    }

    case 'updateClips': {
      for (const id of o.ids) {
        const c = getClip(p, id);
        deepMerge(c, o.patch);
        if (c.text && (o.patch?.text?.content || o.patch?.text?.graphic)) c.label = graphicLabel(c.text);
        markAuthor(c, author, runId);
      }
      return o.ids.length > 1 ? `Ajustar ${o.ids.length} clips` : `Ajustar ${getClip(p, o.ids[0]).label ?? 'clip'}`;
    }

    case 'moveClip': {
      const c = getClip(p, o.id);
      const trackId = o.trackId ?? c.trackId;
      const t = getTrack(p, trackId);
      const compatible = c.kind === 'text' ? t.kind === 'text' : c.kind === 'audio' ? t.kind === 'audio' : t.kind === 'video';
      if (!compatible) throw new Error('Ese clip no va en esa pista');
      c.trackId = trackId;
      c.start = Math.max(0, Math.round(o.start));
      clearSpace(p, trackId, c.start, clipEnd(c), c.id);
      markAuthor(c, author, runId);
      return `Mover ${c.label ?? 'clip'}`;
    }

    case 'moveClips': {
      const moved = new Set(o.moves.map((m) => m.id));
      for (const m of o.moves) {
        const c = getClip(p, m.id);
        const trackId = m.trackId ?? c.trackId;
        const t = getTrack(p, trackId);
        const compatible = c.kind === 'text' ? t.kind === 'text' : c.kind === 'audio' ? t.kind === 'audio' : t.kind === 'video';
        if (!compatible) throw new Error('Ese clip no va en esa pista');
        c.trackId = trackId;
        c.start = Math.max(0, Math.round(m.start));
        markAuthor(c, author, runId);
      }
      for (const id of moved) {
        const c = p.clips.find((x) => x.id === id);
        if (c) clearSpace(p, c.trackId, c.start, clipEnd(c), moved);
      }
      return o.moves.length === 1 ? 'Mover clip' : `Mover ${o.moves.length} clips`;
    }

    case 'pasteClips': {
      if (!o.clips.length) return 'Pegar';
      const first = Math.min(...o.clips.map((c) => c.start));
      const span = Math.max(...o.clips.map((c) => c.start + c.dur)) - first;
      const added: string[] = [];
      const trackFor = (src: Clip) => {
        const kind = src.kind === 'text' ? 'text' : src.kind === 'audio' ? 'audio' : 'video';
        return p.tracks.find((t) => t.id === src.trackId && t.kind === kind) ?? p.tracks.find((t) => t.kind === kind);
      };
      if (o.insert) {
        // insertar: abrir hueco en las pistas afectadas (cortando lo que cruce el punto)
        const at = Math.round(o.at);
        const tracks = new Set(o.clips.map((c) => trackFor(c)?.id).filter(Boolean) as string[]);
        for (const c of [...p.clips]) if (tracks.has(c.trackId) && c.start < at && clipEnd(c) > at) splitClip(p, c, at);
        for (const c of p.clips) if (tracks.has(c.trackId) && c.start >= at) c.start += span;
      }
      for (const src of o.clips) {
        if (src.mediaId && !p.media.some((m) => m.id === src.mediaId)) continue; // medio de otro proyecto
        const track = trackFor(src);
        if (!track) continue;
        const c: Clip = { ...structuredClone(src), id: uid(), trackId: track.id, start: Math.max(0, Math.round(o.at + src.start - first)) };
        delete c.pendingRun;
        markAuthor(c, author, runId);
        clearSpace(p, c.trackId, c.start, clipEnd(c));
        p.clips.push(c);
        added.push(c.id);
      }
      return added.length === 1 ? 'Pegar clip' : `Pegar ${added.length} clips`;
    }

    case 'setCaptions': {
      // pista propia de subtítulos: se reemplaza entera cada vez
      let track = p.tracks.find((t) => t.kind === 'text' && t.name === 'Subtítulos');
      if (!track) {
        let id = 'SUB';
        while (p.tracks.some((t) => t.id === id)) id = `SUB${uid(2)}`;
        track = { id, kind: 'text', name: 'Subtítulos', muted: false, hidden: false, locked: false };
        const firstText = p.tracks.findIndex((t) => t.kind === 'text');
        p.tracks.splice(firstText < 0 ? 0 : firstText + 1, 0, track);
      }
      const tid = track.id;
      p.clips = p.clips.filter((c) => c.trackId !== tid);
      for (const ch of o.chunks) {
        const text = { ...DEFAULT_TEXT, ...o.text, preset: 'caption' as const, content: ch.content, karaoke: ch.karaoke, highlight: [] };
        p.clips.push(makeClip({ trackId: tid, kind: 'text', start: ch.start, dur: Math.max(1, ch.dur), text, label: ch.content }, author));
        markAuthor(p.clips[p.clips.length - 1], author, runId);
      }
      return `Subtítulos (${o.chunks.length})`;
    }

    case 'setStyle':
      if (o.styleId) p.styleId = o.styleId;
      else delete p.styleId;
      return o.styleId ? 'Elegir estilo' : 'Quitar estilo';

    case 'addTemplate': {
      // cada pieza en la primera pista de texto libre; si ninguna lo está, se crea otra
      for (const it of o.items) {
        const start = Math.max(0, Math.round(o.start + it.at));
        const end = start + Math.max(1, Math.round(it.dur));
        const track = freeTextTrack(p, start, end, ctx);
        const text = { ...DEFAULT_TEXT, ...it.text };
        const c = makeClip({ trackId: track.id, kind: 'text', start, dur: end - start, text, label: text.content }, author);
        markAuthor(c, author, runId);
        p.clips.push(c);
      }
      return o.name;
    }

    case 'setMulticam':
      if (o.multicam) p.multicam = { trackIds: [...o.multicam.trackIds], cuts: [...o.multicam.cuts].sort((a, b) => a.f - b.f) };
      else delete p.multicam;
      return o.multicam ? 'Multicámara' : 'Quitar multicámara';

    case 'multicamCut': {
      if (!p.multicam) throw new Error('No hay multicámara');
      if (!p.multicam.trackIds.includes(o.trackId)) throw new Error('Esa pista no es un ángulo de la multicámara');
      const f = Math.max(0, Math.round(o.f));
      const cuts = p.multicam.cuts.filter((c) => c.f !== f);
      cuts.push({ f, trackId: o.trackId });
      cuts.sort((a, b) => a.f - b.f);
      // cortes que no cambian de ángulo sobran
      p.multicam.cuts = cuts.filter((c, i) => i === 0 || c.trackId !== cuts[i - 1].trackId);
      return `Cámara ${p.multicam.trackIds.indexOf(o.trackId) + 1}`;
    }

    case 'setTransition': {
      const c = getClip(p, o.id);
      if (o.transition) c.transitionIn = { kind: o.transition.kind, dur: Math.max(2, Math.min(Math.round(o.transition.dur), c.dur - 1)) };
      else delete c.transitionIn;
      markAuthor(c, author, runId);
      return o.transition ? `Transición ${TRANSITION_LABEL[o.transition.kind].toLowerCase()}` : 'Quitar transición';
    }

    case 'trimClip': {
      const c = getClip(p, o.id);
      if (o.start !== undefined) {
        let ns = Math.round(o.start);
        const minStart = c.kind === 'text' || c.kind === 'image' ? 0 : c.start - Math.floor(c.in / c.speed);
        ns = Math.min(Math.max(ns, Math.max(0, minStart)), clipEnd(c) - 1);
        const delta = ns - c.start;
        c.in += Math.round(delta * c.speed);
        c.start = ns;
        c.dur -= delta;
        // los keyframes quedan anclados al contenido
        for (const prop of Object.keys(c.keyframes) as KfProp[]) {
          c.keyframes[prop] = c.keyframes[prop]!.map((k) => ({ ...k, f: k.f - delta }));
        }
      }
      if (o.end !== undefined) {
        const ne = Math.round(o.end);
        c.dur = Math.max(1, Math.min(ne - c.start, maxDur(p, c)));
      }
      clearSpace(p, c.trackId, c.start, clipEnd(c), c.id);
      markAuthor(c, author, runId);
      return `Recortar ${c.label ?? 'clip'}`;
    }

    case 'split': {
      const locked = new Set(p.tracks.filter((t) => t.locked).map((t) => t.id));
      const targets = p.clips.filter(
        (c) => (!o.ids || o.ids.includes(c.id)) && !locked.has(c.trackId) && c.start < o.at && clipEnd(c) > o.at,
      );
      for (const c of targets) {
        const r = splitClip(p, c, o.at);
        markAuthor(c, author, runId);
        if (r) markAuthor(r, author, runId);
      }
      return targets.length ? `Cortar en ${fmtTime(o.at, p.fps)}` : 'Cortar (nada bajo el cabezal)';
    }

    case 'deleteClips': {
      const del = p.clips.filter((c) => o.ids.includes(c.id));
      p.clips = p.clips.filter((c) => !o.ids.includes(c.id));
      if (o.ripple) {
        // por pista: cada hueco que deja un clip se cierra
        for (const d of [...del].sort((a, b) => b.start - a.start)) {
          for (const c of p.clips) if (c.trackId === d.trackId && c.start >= clipEnd(d)) c.start -= d.dur;
        }
      }
      const what = del.length === 1 ? '1 clip' : `${del.length} clips`;
      return o.ripple ? `Borrar y cerrar ${what}` : `Borrar ${what}`;
    }

    case 'deleteRanges': {
      const ranges = [...o.ranges].filter((r) => r.end > r.start).sort((a, b) => b.start - a.start);
      const locked = new Set(p.tracks.filter((t) => t.locked).map((t) => t.id));
      const affects = (c: Clip) => !locked.has(c.trackId) && (!o.trackIds || o.trackIds.includes(c.trackId));
      let total = 0;
      for (const r of ranges) {
        const s = Math.round(r.start);
        const e = Math.round(r.end);
        for (const c of [...p.clips]) if (affects(c)) splitClip(p, c, s);
        for (const c of [...p.clips]) if (affects(c)) splitClip(p, c, e);
        p.clips = p.clips.filter((c) => !(affects(c) && c.start >= s && clipEnd(c) <= e));
        for (const c of p.clips) if (affects(c) && c.start >= e) c.start -= e - s;
        p.markers = p.markers.filter((m) => m.f < s || m.f >= e).map((m) => (m.f >= e ? { ...m, f: m.f - (e - s) } : m));
        // el clip que queda justo después del corte lleva la marca de quién cortó
        for (const c of p.clips) if (affects(c) && c.start === s) markAuthor(c, author, runId);
        total += e - s;
      }
      const secs = (total / p.fps).toFixed(1);
      return ranges.length === 1 ? `Quitar 1 tramo (${secs} s)` : `Quitar ${ranges.length} tramos (${secs} s)`;
    }

    case 'setSpeed': {
      const c = getClip(p, o.id);
      const speed = Math.min(8, Math.max(0.1, o.speed));
      const srcLen = c.dur * c.speed;
      c.speed = speed;
      c.dur = Math.max(1, Math.round(srcLen / speed));
      markAuthor(c, author, runId);
      return `Velocidad ${speed}×`;
    }

    case 'setKeyframe': {
      const c = getClip(p, o.id);
      const list = (c.keyframes[o.prop] ?? []).filter((k) => k.f !== o.f);
      list.push({ f: Math.round(o.f), v: o.v, ease: o.ease ?? 'smooth' });
      list.sort((a, b) => a.f - b.f);
      c.keyframes[o.prop] = list;
      markAuthor(c, author, runId);
      return `Keyframe de ${PROP_LABEL[o.prop]}`;
    }

    case 'removeKeyframe': {
      const c = getClip(p, o.id);
      c.keyframes[o.prop] = (c.keyframes[o.prop] ?? []).filter((k) => k.f !== o.f);
      if (!c.keyframes[o.prop]!.length) delete c.keyframes[o.prop];
      return `Quitar keyframe de ${PROP_LABEL[o.prop]}`;
    }

    case 'setKeyframes': {
      const c = getClip(p, o.id);
      if (o.keyframes.length) c.keyframes[o.prop] = [...o.keyframes].sort((a, b) => a.f - b.f);
      else delete c.keyframes[o.prop];
      markAuthor(c, author, runId);
      return `Animar ${PROP_LABEL[o.prop]}`;
    }

    case 'closeGaps': {
      let cursor = 0;
      for (const c of p.clips.filter((x) => x.trackId === o.trackId).sort((a, b) => a.start - b.start)) {
        c.start = cursor;
        cursor = clipEnd(c);
      }
      return `Cerrar huecos en ${o.trackId}`;
    }

    case 'addMarker':
      p.markers.push({ id: uid(), f: o.f, label: o.label, author });
      return `Marcador «${o.label}»`;

    case 'adoptVariant':
      // una opción de Claude reemplaza el timeline (sus medios nuevos se suman a los del proyecto)
      p.tracks = structuredClone(o.tracks);
      p.clips = structuredClone(o.clips);
      p.markers = structuredClone(o.markers);
      p.aspect = o.aspect;
      if (o.styleId) p.styleId = o.styleId;
      else delete p.styleId;
      if (o.multicam) p.multicam = structuredClone(o.multicam);
      else delete p.multicam;
      for (const m of o.media) if (!p.media.some((x) => x.id === m.id)) p.media.push(structuredClone(m));
      return 'Elegir una opción de Claude';

    case 'acceptRun':
      for (const c of p.clips) if (c.pendingRun === o.runId) delete c.pendingRun;
      return 'Aceptar cambios de Claude';

    case 'addMedia':
      p.media.push(o.media);
      return `Importar ${o.media.name}`;

    case 'updateMedia': {
      const m = p.media.find((x) => x.id === o.id);
      if (m) Object.assign(m, o.patch);
      return 'Medio actualizado';
    }
  }
}

export const PROP_LABEL: Record<KfProp, string> = {
  scale: 'escala',
  x: 'posición X',
  y: 'posición Y',
  rotation: 'rotación',
  opacity: 'opacidad',
  volume: 'volumen',
  blur: 'desenfoque',
};

export function fmtTime(frames: number, fps: number, withFrames = false) {
  const total = frames / fps;
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  const base = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  if (!withFrames) return base;
  const f = Math.round(frames % fps);
  return `${base}:${String(f).padStart(2, '0')}`;
}

/** Ops que no deben quedar en el historial de deshacer (estado de medios). */
export const SILENT_OPS = new Set<Op['op']>(['updateMedia']);
