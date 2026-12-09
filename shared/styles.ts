// Estilos de edición (.estilo): un paquete compartible con tipografía, subtítulos, color,
// transiciones, zooms y una receta en texto para que Claude edite «a la manera» del estilo.
import type { Op } from './ops';
import { clipEnd } from './ops';
import { timelineWords } from './transcript';
import type { ColorAdjust, Project, TextProps, TransitionKind } from './types';

export const STYLE_FORMAT = 'cadencia.estilo' as const;

export interface EditStyle {
  format: typeof STYLE_FORMAT;
  version: 1;
  id: string;
  name: string;
  author?: string;
  description?: string;
  tags?: string[];
  /** color de acento para la tarjeta y los resaltados */
  accent: string;
  text?: { title?: Partial<TextProps>; caption?: Partial<TextProps>; lower?: Partial<TextProps> };
  captions?: { maxWords: number; y: number; karaoke: boolean } | null;
  color?: ColorAdjust | null;
  transitions?: { kind: TransitionKind; dur: number; every: 'all' | 'alternate' } | null;
  /** zooms de énfasis: acercamiento suave cada `every` segundos */
  zoom?: { amount: number; every: number } | null;
  /** instrucciones para Claude: ritmo, qué cortar, cuándo poner textos… */
  recipe?: string;
  builtIn?: boolean;
  /** de dónde viene en la biblioteca local */
  source?: 'builtin' | 'own' | 'community' | 'online';
  /** página del archivo en GitHub (estilos de la biblioteca en línea) */
  onlineUrl?: string;
  /** cuándo se publicó en la comunidad */
  publishedAt?: number;
  createdAt?: number;
}

export type StylePart = 'text' | 'captions' | 'color' | 'transitions' | 'zoom';

export const PART_LABEL: Record<StylePart, string> = {
  text: 'Tipografía de los textos',
  captions: 'Subtítulos automáticos',
  color: 'Look de color',
  transitions: 'Transiciones en los cortes',
  zoom: 'Zooms de énfasis',
};

/** Partes que el estilo realmente define. */
export function styleParts(s: EditStyle): StylePart[] {
  const out: StylePart[] = [];
  if (s.text && Object.keys(s.text).length) out.push('text');
  if (s.captions) out.push('captions');
  if (s.color) out.push('color');
  if (s.transitions) out.push('transitions');
  if (s.zoom) out.push('zoom');
  return out;
}

const base = { format: STYLE_FORMAT, version: 1 as const, builtIn: true, author: 'Cadencia' };

export const BUILTIN_STYLES: EditStyle[] = [
  {
    ...base,
    id: 'vivo',
    name: 'Vivo',
    author: 'Cadencia',
    description: 'Color vivo para D-Log M, cortes secos al ritmo y subtítulos con la palabra activa resaltada.',
    tags: ['vlog', 'reels', 'D-Log M'],
    accent: '#f0a040',
    text: {
      title: { font: 'Bricolage Grotesque Variable', weight: 800, uppercase: true, color: '#ffffff', highlightColor: '#f0a040', strokeWidth: 0, shadow: 0.45, letterSpacing: -0.02, anim: 'pop' },
      caption: { font: 'Montserrat Variable', weight: 800, uppercase: false, color: '#ffffff', highlightColor: '#f0a040', strokeWidth: 3, strokeColor: '#000000', shadow: 0.6, size: 72, anim: 'none' },
      lower: { font: 'Inter Variable', weight: 600, color: '#ffffff', background: '#0c0b0e', boxOpacity: 0.82 },
    },
    captions: { maxWords: 3, y: 0.72, karaoke: true },
    color: { exposure: 8, contrast: 28, saturation: 45, temperature: 12 },
    transitions: null,
    zoom: { amount: 1.1, every: 4 },
    recipe:
      'Ritmo ágil: quita silencios y muletillas, cortes secos (sin transiciones) y nada de relleno. ' +
      'Un título corto y potente al inicio (máx. 4 palabras, resalta la palabra clave). ' +
      'Zoom de énfasis suave en las frases importantes. Subtítulos de 2–3 palabras con la palabra activa resaltada.',
  },
  {
    ...base,
    id: 'energetico',
    name: 'Energético',
    description: 'Para TikTok: letras gruesas con contorno, subtítulos de 2 palabras, empujes y zooms frecuentes.',
    tags: ['tiktok', 'shorts', 'hype'],
    accent: '#ffd23f',
    text: {
      title: { font: 'Anton', weight: 400, uppercase: true, color: '#ffffff', highlightColor: '#ffd23f', strokeWidth: 6, strokeColor: '#000000', shadow: 0.2, letterSpacing: 0.01, anim: 'bounce' },
      caption: { font: 'Anton', weight: 400, uppercase: true, color: '#ffffff', highlightColor: '#ffd23f', strokeWidth: 5, strokeColor: '#000000', shadow: 0.3, size: 96, letterSpacing: 0.02, anim: 'none' },
    },
    captions: { maxWords: 2, y: 0.62, karaoke: true },
    color: { exposure: 6, contrast: 22, saturation: 30, temperature: 0 },
    transitions: { kind: 'push', dur: 8, every: 'alternate' },
    zoom: { amount: 1.15, every: 3 },
    recipe: 'Muy rápido: ningún plano de más de 3 segundos, gancho fuerte en el primer segundo, quita todos los silencios. Zooms en cada remate.',
  },
  {
    ...base,
    id: 'minimal',
    name: 'Minimal',
    description: 'Limpio y sobrio: Inter, subtítulos de una línea abajo, sin efectos.',
    tags: ['marca', 'producto', 'limpio'],
    accent: '#e8e6ea',
    text: {
      title: { font: 'Inter Variable', weight: 600, uppercase: false, color: '#ffffff', highlightColor: '#9fd0ff', strokeWidth: 0, shadow: 0.25, letterSpacing: -0.03, anim: 'fade' },
      caption: { font: 'Inter Variable', weight: 600, uppercase: false, color: '#ffffff', highlightColor: '#9fd0ff', strokeWidth: 0, shadow: 0.5, size: 56, anim: 'none' },
      lower: { font: 'Inter Variable', weight: 500, color: '#111111', background: '#ffffff', boxOpacity: 0.95 },
    },
    captions: { maxWords: 6, y: 0.8, karaoke: false },
    color: { exposure: 2, contrast: 6, saturation: -4, temperature: 0 },
    transitions: { kind: 'crossfade', dur: 10, every: 'all' },
    zoom: null,
    recipe: 'Edición pausada y clara. Deja respirar las frases, quita solo silencios largos (más de 0,8 s). Textos mínimos.',
  },
  {
    ...base,
    id: 'podcast',
    name: 'Podcast',
    description: 'Subtítulos en caja blanca, rótulos con nombre y un look cálido.',
    tags: ['podcast', 'entrevista'],
    accent: '#ff7a59',
    text: {
      title: { font: 'Poppins', weight: 800, uppercase: false, color: '#ffffff', highlightColor: '#ff7a59', strokeWidth: 0, shadow: 0.4, anim: 'slide' },
      caption: { font: 'Poppins', weight: 700, uppercase: false, color: '#111111', highlightColor: '#ff7a59', background: '#ffffff', boxOpacity: 1, strokeWidth: 0, shadow: 0, size: 58, anim: 'none' },
      lower: { font: 'Poppins', weight: 600, color: '#ffffff', background: '#ff7a59', boxOpacity: 0.95 },
    },
    captions: { maxWords: 4, y: 0.76, karaoke: true },
    color: { exposure: 4, contrast: 10, saturation: 8, temperature: 22 },
    transitions: null,
    zoom: { amount: 1.08, every: 6 },
    recipe: 'Conserva las ideas completas, quita muletillas y silencios de más de 0,6 s. Pon un rótulo con el nombre de quien habla al inicio.',
  },
  {
    ...base,
    id: 'cine',
    name: 'Cine',
    description: 'Títulos con serifa en cursiva, color apagado y fundidos a negro.',
    tags: ['cinemático', 'documental'],
    accent: '#d9c7a3',
    text: {
      title: { font: 'Playfair Display Variable', weight: 500, italic: true, uppercase: false, color: '#f4efe6', highlightColor: '#d9c7a3', strokeWidth: 0, shadow: 0.5, letterSpacing: 0, anim: 'fade' },
      caption: { font: 'Inter Variable', weight: 500, uppercase: false, color: '#f4efe6', highlightColor: '#d9c7a3', strokeWidth: 0, shadow: 0.7, size: 48, anim: 'none' },
    },
    captions: { maxWords: 7, y: 0.85, karaoke: false },
    color: { exposure: 2, contrast: -10, saturation: -30, temperature: 10 },
    transitions: { kind: 'black', dur: 18, every: 'all' },
    zoom: null,
    recipe: 'Ritmo lento y contemplativo: planos largos, fundidos a negro entre escenas, títulos breves y poéticos.',
  },
];

// ---------------- Aplicar un estilo ----------------

/** Operaciones (deterministas) para aplicar las partes elegidas de un estilo al proyecto. */
export function styleOps(p: Project, s: EditStyle, parts: StylePart[]): Op[] {
  const ops: Op[] = [];
  const want = new Set(parts);

  if (want.has('text') && s.text) {
    for (const preset of ['title', 'caption', 'lower'] as const) {
      const patch = s.text[preset];
      if (!patch) continue;
      const ids = p.clips.filter((c) => c.kind === 'text' && c.text?.preset === preset).map((c) => c.id);
      // no se tocan contenido, tamaño ni posición de los títulos existentes (solo el aspecto)
      const { size: _size, y: _y, ...look } = patch;
      if (ids.length) ops.push({ op: 'updateClips', ids, patch: { text: preset === 'caption' ? patch : look } });
    }
  }

  if (want.has('color') && s.color) {
    const ids = p.clips.filter((c) => c.kind === 'video' || c.kind === 'image').map((c) => c.id);
    if (ids.length) ops.push({ op: 'updateClips', ids, patch: { color: s.color } });
  }

  if (want.has('transitions')) {
    for (const t of p.tracks.filter((x) => x.kind === 'video')) {
      const clips = p.clips.filter((c) => c.trackId === t.id && c.kind !== 'text').sort((a, b) => a.start - b.start);
      let n = 0;
      for (let i = 1; i < clips.length; i++) {
        if (Math.abs(clipEnd(clips[i - 1]) - clips[i].start) > 1) continue;
        const on = !!s.transitions && (s.transitions.every === 'all' || n % 2 === 0);
        n++;
        ops.push({ op: 'setTransition', id: clips[i].id, transition: on && s.transitions ? { kind: s.transitions.kind, dur: s.transitions.dur } : null });
      }
    }
  }

  if (want.has('zoom') && s.zoom) {
    const every = Math.round(s.zoom.every * p.fps);
    for (const c of p.clips.filter((x) => x.kind === 'video' && !x.keyframes.scale?.length)) {
      // acercamientos suaves alternados: entra, se mantiene y vuelve
      const kfs: { f: number; v: number; ease: 'smooth' }[] = [];
      for (let f = 0, k = 0; f < c.dur; f += every, k++) {
        const v = k % 2 === 1 ? s.zoom.amount : 1;
        kfs.push({ f, v, ease: 'smooth' });
      }
      if (kfs.length > 1) ops.push({ op: 'setKeyframes', id: c.id, prop: 'scale', keyframes: kfs });
    }
  }

  if (want.has('captions') && s.captions) {
    const chunks = captionChunks(p, s.captions.maxWords);
    if (chunks.length) {
      ops.push({
        op: 'setCaptions',
        chunks: s.captions.karaoke ? chunks : chunks.map(({ karaoke: _k, ...c }) => c),
        text: { ...DEFAULT_CAPTION, ...s.text?.caption, preset: 'caption', y: s.captions.y },
      });
    }
  }

  return ops;
}

const DEFAULT_CAPTION: Partial<TextProps> = { preset: 'caption', size: 66, weight: 800, color: '#ffffff', highlightColor: '#f0a040', anim: 'none', uppercase: false };

export interface CaptionChunk {
  start: number;
  dur: number;
  content: string;
  /** palabras con tiempos en fotogramas relativos al inicio del subtítulo */
  karaoke?: { w: string; s: number; e: number }[];
}

/** Agrupa la transcripción del timeline en subtítulos cortos. */
export function captionChunks(p: Project, maxWords = 3): CaptionChunk[] {
  const fps = p.fps;
  const words = timelineWords(p);
  const groups: (typeof words)[] = [];
  let cur: typeof words = [];
  for (const w of words) {
    const last = cur.at(-1);
    if (last && (cur.length >= maxWords || w.s - last.e > 0.45 || /[.?!…,;:]$/.test(last.w))) {
      groups.push(cur);
      cur = [];
    }
    cur.push(w);
  }
  if (cur.length) groups.push(cur);

  const out: CaptionChunk[] = [];
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    const start = Math.round(g[0].s * fps);
    let end = Math.round(g.at(-1)!.e * fps);
    // pegar al siguiente si el hueco es corto (evita parpadeos)
    const next = groups[i + 1];
    if (next && Math.round(next[0].s * fps) - end < 8) end = Math.round(next[0].s * fps);
    end = Math.max(end, start + 6);
    out.push({
      start,
      dur: end - start,
      content: g.map((w) => w.w).join(' '),
      karaoke: g.map((w) => ({ w: w.w, s: Math.max(0, Math.round(w.s * fps) - start), e: Math.round(w.e * fps) - start })),
    });
  }
  return out;
}

/** Construye un estilo a partir de lo que tiene el proyecto ahora mismo. */
export function styleFromProject(p: Project, meta: { id: string; name: string; description?: string; recipe?: string; author?: string }): EditStyle {
  const byPreset = (preset: TextProps['preset']) => {
    const c = p.clips.find((x) => x.kind === 'text' && x.text?.preset === preset);
    if (!c?.text) return undefined;
    const { content: _c, highlight: _h, karaoke: _k, x: _x, ...rest } = c.text;
    return rest;
  };
  const colored = p.clips.find((c) => (c.kind === 'video' || c.kind === 'image') && Object.values(c.color).some((v) => v !== 0));
  const trans = p.clips.map((c) => c.transitionIn).filter(Boolean);
  const top = trans.length ? trans.sort((a, b) => trans.filter((t) => t!.kind === b!.kind).length - trans.filter((t) => t!.kind === a!.kind).length)[0]! : null;
  const caption = byPreset('caption');
  const capClips = p.clips.filter((c) => c.text?.preset === 'caption');
  const avgWords = capClips.length ? Math.round(capClips.reduce((n, c) => n + (c.text?.content.split(/\s+/).length ?? 0), 0) / capClips.length) : 3;
  return {
    format: STYLE_FORMAT,
    version: 1,
    id: meta.id,
    name: meta.name,
    author: meta.author,
    description: meta.description,
    tags: [],
    accent: caption?.highlightColor ?? byPreset('title')?.highlightColor ?? '#f2766a',
    text: { title: byPreset('title'), caption, lower: byPreset('lower') },
    captions: caption ? { maxWords: Math.max(1, Math.min(8, avgWords)), y: caption.y ?? 0.75, karaoke: capClips.some((c) => !!c.text?.karaoke) } : null,
    color: colored?.color ?? null,
    transitions: top ? { kind: top.kind, dur: top.dur, every: 'all' } : null,
    zoom: null,
    recipe: meta.recipe,
    createdAt: Date.now(),
  };
}

/** Comprueba que un objeto importado sea un estilo válido. */
export function parseStyle(raw: unknown): EditStyle {
  const s = raw as EditStyle;
  if (!s || typeof s !== 'object' || s.format !== STYLE_FORMAT) throw new Error('No es un archivo .estilo de Cadencia');
  if (typeof s.name !== 'string' || !s.name.trim()) throw new Error('El estilo no tiene nombre');
  return { ...s, builtIn: false };
}
