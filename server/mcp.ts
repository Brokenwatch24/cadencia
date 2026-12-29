// Servidor MCP (stdio) que Claude Code usa para editar el proyecto abierto en Cadencia.
// Habla con el servidor local por HTTP; los tiempos que ve Claude van en segundos del timeline.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import type { Op } from '../shared/ops';
import type { Clip, Project } from '../shared/types';
import { timelineWords, toLines } from '../shared/transcript';
import { FONTS } from '../shared/fonts';
import { timelineBeats } from '../shared/audio';
import { captionChunks, styleOps, styleParts, type EditStyle } from '../shared/styles';
import { DEFAULT_CHROMA, GRADE_PRESETS } from '../shared/grade';
import { RAMP_PRESETS } from '../shared/ramp';
import { STICKER_LOOPS, STICKER_TEXT, TEMPLATES } from '../shared/templates';
import { GRAPHIC_PRESETS } from '../shared/graphics';

const API = process.env.CADENCIA_API ?? 'http://127.0.0.1:4717';
const PID = process.env.CADENCIA_PROJECT!;
const RUN = process.env.CADENCIA_RUN;

async function api<T = any>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API}/api/projects/${PID}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j as T;
}

const getProject = async () => (await api<{ project: Project }>('')).project;
const ops = (list: Op[]) => api('/ops', { method: 'POST', body: JSON.stringify({ ops: list, author: 'claude', runId: RUN }) });

const s = (frames: number, fps: number) => (frames / fps).toFixed(2);
const fr = (sec: number, fps: number) => Math.round(sec * fps);
const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] });

async function done(msg: string) {
  const p = await getProject();
  const dur = p.clips.reduce((m, c) => Math.max(m, c.start + c.dur), 0);
  return text(`${msg}\nDuración total ahora: ${s(dur, p.fps)} s.`);
}

function describe(p: Project) {
  const fps = p.fps;
  const dur = p.clips.reduce((m, c) => Math.max(m, c.start + c.dur), 0);
  const lines = [`Proyecto «${p.name}» · formato ${p.aspect} · ${fps} fps · duración ${s(dur, fps)} s`];
  lines.push('Pistas (de arriba a abajo; las de arriba tapan a las de abajo):');
  for (const t of p.tracks) lines.push(`- ${t.id} «${t.name}» [${t.kind}]${t.muted ? ' silenciada' : ''}${t.hidden ? ' oculta' : ''}${t.locked ? ' bloqueada' : ''}`);
  if (p.multicam)
    lines.push(
      `Multicámara: ángulos ${p.multicam.trackIds.map((id, i) => `${i + 1}=${id}`).join(', ')}; cortes: ${p.multicam.cuts.map((c) => `${s(c.f, fps)}s→${p.multicam!.trackIds.indexOf(c.trackId) + 1}`).join(', ')}`,
    );
  lines.push('Clips (tiempos del timeline en s):');
  for (const t of p.tracks) {
    for (const c of p.clips.filter((x) => x.trackId === t.id).sort((a, b) => a.start - b.start)) {
      const m = p.media.find((x) => x.id === c.mediaId);
      const parts = [`- ${c.id} · ${t.id} · ${c.kind}`, c.kind === 'text' ? `«${c.text?.content}»` : `«${m?.name ?? '?'}»`, `${s(c.start, fps)}–${s(c.start + c.dur, fps)}`];
      if (c.kind === 'video' || c.kind === 'audio') parts.push(`fuente ${s(c.in, fps)}–${s(c.in + c.dur * c.speed, fps)}`);
      if (c.speed !== 1) parts.push(`vel ${c.speed}×`);
      if (c.kind !== 'text' && c.kind !== 'image') parts.push(c.muted ? 'mudo' : `vol ${Math.round(c.volume * 100)}%`);
      if (c.transform.scale !== 1) parts.push(`escala ${c.transform.scale}`);
      const kf = Object.keys(c.keyframes);
      if (kf.length) parts.push(`animado: ${kf.join(', ')}`);
      if (c.kind === 'text') parts.push(`anim ${c.text?.anim}${c.text?.font ? ` · fuente ${c.text.font}` : ''}`);
      if (c.text?.graphic) {
        const { kind, ...data } = c.text.graphic;
        parts.push(`infografía ${kind} ${JSON.stringify(data)}`);
      }
      if (c.transitionIn) parts.push(`transición de entrada ${c.transitionIn.kind} ${s(c.transitionIn.dur, fps)} s`);
      if (c.gain) parts.push(`ganancia ${c.gain > 0 ? '+' : ''}${c.gain} dB`);
      if (c.fx) {
        const fx = Object.entries(c.fx).filter(([k, v]) => k !== 'mask' && v).map(([k, v]) => `${k} ${v}`);
        if (c.fx.mask) fx.push(`máscara ${c.fx.mask.shape}${c.fx.mask.invert ? ' invertida' : ''} en ${c.fx.mask.x},${c.fx.mask.y} (${c.fx.mask.w}×${c.fx.mask.h})`);
        if (fx.length) parts.push(`efectos: ${fx.join(', ')}`);
      }
      lines.push(parts.join(' · '));
    }
  }
  lines.push('Medios importados:');
  for (const m of p.media) {
    lines.push(
      `- ${m.id} «${m.name}» ${m.kind} ${m.width}x${m.height} ${m.duration.toFixed(1)} s · transcripción: ${m.transcriptStatus === 'ready' ? 'sí' : m.transcriptStatus === 'processing' ? 'en proceso' : 'no'}${m.status !== 'ready' ? ` · ${m.status}` : ''}${m.loudness != null ? ` · ${m.loudness} LUFS` : ''}${m.bpm ? ` · ${m.bpm} BPM` : ''}${m.clean?.on ? ' · voz limpia' : ''}${m.lut ? ` · LUT ${m.lut.name}` : ''}${m.bg ? ` · fondo ${m.bg.mode === 'blur' ? 'desenfocado' : 'quitado'} (${m.bg.status})` : ''}`,
    );
  }
  if (p.markers.length) lines.push('Marcadores: ' + p.markers.map((m) => `${s(m.f, fps)} «${m.label}»`).join(', '));
  return lines.join('\n');
}

const server = new McpServer({ name: 'cadencia', version: '0.1.0' });

server.registerTool(
  'get_project',
  { description: 'Estado del proyecto: pistas, clips con tiempos, medios importados y marcadores. Llámala antes de editar.' },
  async () => text(describe(await getProject())),
);

server.registerTool(
  'get_transcript',
  {
    description:
      'Transcripción de lo que se oye en el timeline, con tiempos del timeline. Por defecto agrupa en frases; con words=true lista cada palabra con su inicio y fin (útil para cortes precisos).',
    inputSchema: { start: z.number().optional(), end: z.number().optional(), words: z.boolean().optional() },
  },
  async ({ start, end, words }) => {
    const p = await getProject();
    let list = timelineWords(p);
    if (start !== undefined) list = list.filter((w) => w.e > start);
    if (end !== undefined) list = list.filter((w) => w.s < end);
    if (!list.length) {
      const pending = p.media.some((m) => m.transcriptStatus === 'processing');
      return text(pending ? 'La transcripción todavía se está procesando.' : 'No hay transcripción para ese tramo (puede que no esté instalada la transcripción local o que no haya voz).');
    }
    if (words) return text(list.map((w) => `${w.s.toFixed(2)}-${w.e.toFixed(2)} ${w.w}`).join('\n'));
    const lines = toLines(list).map((l) => `[${l[0].s.toFixed(2)}–${l.at(-1)!.e.toFixed(2)}] ${l.map((w) => w.w).join(' ')}`);
    return text(lines.join('\n'));
  },
);

server.registerTool(
  'get_frames',
  {
    description: 'Mira cómo se ve el material: hasta 6 fotogramas entre start y end (segundos del timeline). Son fotogramas del clip de video visible SIN títulos, zoom ni color aplicados (esos los ve el usuario en el visor).',
    inputSchema: { start: z.number(), end: z.number(), count: z.number().int().min(1).max(6).optional() },
  },
  async ({ start, end, count }) => {
    const p = await getProject();
    const n = count ?? 4;
    const content: any[] = [];
    for (let i = 0; i < n; i++) {
      const tsec = n === 1 ? start : start + ((end - start) * i) / (n - 1);
      const f = Math.min(fr(tsec, p.fps), Math.max(0, p.clips.reduce((m, c) => Math.max(m, c.start + c.dur), 0) - 1));
      const r = await api<{ image: string | null }>(`/frame?f=${f}`);
      content.push({ type: 'text', text: `Fotograma en ${tsec.toFixed(2)} s:` });
      content.push(r.image ? { type: 'image', data: r.image, mimeType: 'image/jpeg' } : { type: 'text', text: '(no hay video visible aquí)' });
    }
    return { content };
  },
);

server.registerTool(
  'find_silences',
  {
    description: 'Busca tramos sin voz en el timeline (ignora la pista de música). Devuelve rangos en segundos listos para cut_ranges.',
    inputSchema: {
      min_duration: z.number().optional().describe('segundos mínimos de silencio (por defecto 0.5)'),
      threshold_db: z.number().optional().describe('umbral en dBFS (por defecto -38)'),
      padding: z.number().optional().describe('aire que se deja junto a la voz, en s (por defecto 0.1)'),
      start: z.number().optional(),
      end: z.number().optional(),
    },
  },
  async (a) => {
    const p = await getProject();
    const q = new URLSearchParams({
      minDur: String(a.min_duration ?? 0.5),
      thresholdDb: String(a.threshold_db ?? -38),
      padding: String(a.padding ?? 0.1),
    });
    if (a.start !== undefined) q.set('start', String(fr(a.start, p.fps)));
    if (a.end !== undefined) q.set('end', String(fr(a.end, p.fps)));
    const r = await api<{ ranges: { start: number; end: number }[] }>(`/silences?${q}`);
    if (!r.ranges.length) return text('No encontré silencios con esos parámetros.');
    const total = r.ranges.reduce((m, x) => m + x.end - x.start, 0) / p.fps;
    return text(`${r.ranges.length} silencios (${total.toFixed(1)} s en total):\n` + r.ranges.map((x) => `${s(x.start, p.fps)}-${s(x.end, p.fps)}`).join('\n'));
  },
);

server.registerTool(
  'cut_ranges',
  {
    description:
      'Quita uno o varios tramos del timeline y cierra el hueco (ripple). Afecta todas las pistas desbloqueadas, o solo track_ids si se indican. Tiempos en segundos del timeline ANTES del corte (la herramienta los procesa de atrás hacia adelante).',
    inputSchema: {
      ranges: z.array(z.object({ start: z.number(), end: z.number() })).min(1),
      track_ids: z.array(z.string()).optional(),
    },
  },
  async ({ ranges, track_ids }) => {
    const p = await getProject();
    await ops([{ op: 'deleteRanges', ranges: ranges.map((r) => ({ start: fr(r.start, p.fps), end: fr(r.end, p.fps) })), trackIds: track_ids }]);
    return done(`Quité ${ranges.length} tramo(s).`);
  },
);

server.registerTool(
  'split_at',
  { description: 'Corta (divide) los clips que pasan por ese tiempo. Opcionalmente solo los clip_ids dados.', inputSchema: { time: z.number(), clip_ids: z.array(z.string()).optional() } },
  async ({ time, clip_ids }) => {
    const p = await getProject();
    await ops([{ op: 'split', at: fr(time, p.fps), ids: clip_ids }]);
    return done(`Corté en ${time.toFixed(2)} s.`);
  },
);

server.registerTool(
  'trim_clip',
  { description: 'Mueve el borde izquierdo (start) y/o derecho (end) de un clip, en segundos del timeline. No cierra huecos.', inputSchema: { clip_id: z.string(), start: z.number().optional(), end: z.number().optional() } },
  async ({ clip_id, start, end }) => {
    const p = await getProject();
    await ops([{ op: 'trimClip', id: clip_id, start: start === undefined ? undefined : fr(start, p.fps), end: end === undefined ? undefined : fr(end, p.fps) }]);
    return done('Clip recortado.');
  },
);

server.registerTool(
  'move_clip',
  { description: 'Mueve un clip a otro tiempo y/o pista. Sobrescribe lo que haya debajo.', inputSchema: { clip_id: z.string(), start: z.number(), track_id: z.string().optional() } },
  async ({ clip_id, start, track_id }) => {
    const p = await getProject();
    await ops([{ op: 'moveClip', id: clip_id, start: fr(start, p.fps), trackId: track_id }]);
    return done('Clip movido.');
  },
);

server.registerTool(
  'delete_clips',
  { description: 'Borra clips. Con ripple=true cierra el hueco en su pista.', inputSchema: { clip_ids: z.array(z.string()).min(1), ripple: z.boolean().optional() } },
  async ({ clip_ids, ripple }) => {
    await ops([{ op: 'deleteClips', ids: clip_ids, ripple: ripple ?? false }]);
    return done(`Borré ${clip_ids.length} clip(s).`);
  },
);

server.registerTool(
  'set_clip',
  {
    description:
      'Ajusta propiedades fijas de uno o varios clips. scale 1 = llena el lienzo; x/y en px del lienzo; opacity 0-1; volume 0-2; fades en segundos; color de -100 a 100; blur en px.',
    inputSchema: {
      clip_ids: z.array(z.string()).min(1),
      volume: z.number().optional(),
      muted: z.boolean().optional(),
      fade_in: z.number().optional(),
      fade_out: z.number().optional(),
      scale: z.number().optional(),
      x: z.number().optional(),
      y: z.number().optional(),
      rotation: z.number().optional(),
      opacity: z.number().optional(),
      exposure: z.number().optional(),
      contrast: z.number().optional(),
      saturation: z.number().optional(),
      temperature: z.number().optional(),
      blur: z.number().optional(),
    },
  },
  async (a) => {
    const p = await getProject();
    const patch: Partial<Clip> & any = {};
    if (a.volume !== undefined) patch.volume = a.volume;
    if (a.muted !== undefined) patch.muted = a.muted;
    if (a.fade_in !== undefined) patch.fadeIn = fr(a.fade_in, p.fps);
    if (a.fade_out !== undefined) patch.fadeOut = fr(a.fade_out, p.fps);
    if (a.blur !== undefined) patch.blur = a.blur;
    const tr: any = {};
    for (const k of ['scale', 'x', 'y', 'rotation', 'opacity'] as const) if (a[k] !== undefined) tr[k] = a[k];
    if (Object.keys(tr).length) patch.transform = tr;
    const col: any = {};
    for (const k of ['exposure', 'contrast', 'saturation', 'temperature'] as const) if (a[k] !== undefined) col[k] = a[k];
    if (Object.keys(col).length) patch.color = col;
    await ops([{ op: 'updateClips', ids: a.clip_ids, patch }]);
    return done('Clips ajustados.');
  },
);

server.registerTool(
  'set_speed',
  { description: 'Cambia la velocidad de un clip (0.1 a 8). La duración en el timeline cambia en proporción.', inputSchema: { clip_id: z.string(), speed: z.number() } },
  async ({ clip_id, speed }) => {
    await ops([{ op: 'setSpeed', id: clip_id, speed }]);
    return done(`Velocidad ${speed}×.`);
  },
);

const EASE = z.enum(['linear', 'smooth', 'in', 'out', 'bounce']);

server.registerTool(
  'animate',
  {
    description:
      'Anima una propiedad de un clip con keyframes. time en segundos RELATIVOS al inicio del clip. Propiedades: scale, x, y, rotation, opacity, volume, blur. ease define la curva que llega a ese keyframe. Reemplaza los keyframes previos de esa propiedad (lista vacía = quitar animación).',
    inputSchema: {
      clip_id: z.string(),
      property: z.enum(['scale', 'x', 'y', 'rotation', 'opacity', 'volume', 'blur']),
      keyframes: z.array(z.object({ time: z.number(), value: z.number(), ease: EASE.optional() })),
    },
  },
  async ({ clip_id, property, keyframes }) => {
    const p = await getProject();
    await ops([{ op: 'setKeyframes', id: clip_id, prop: property, keyframes: keyframes.map((k) => ({ f: fr(k.time, p.fps), v: k.value, ease: k.ease ?? 'smooth' })) }]);
    return done(`Animé ${property} con ${keyframes.length} keyframes.`);
  },
);

server.registerTool(
  'add_zoom',
  {
    description: 'Atajo: zoom suave sobre un clip entre start y end (segundos del timeline). Por defecto de 1 a 1.15 con curva smooth.',
    inputSchema: { clip_id: z.string(), start: z.number().optional(), end: z.number().optional(), from: z.number().optional(), to: z.number().optional(), ease: EASE.optional() },
  },
  async (a) => {
    const p = await getProject();
    const c = p.clips.find((x) => x.id === a.clip_id);
    if (!c) throw new Error('No existe ese clip');
    const f0 = a.start === undefined ? 0 : fr(a.start, p.fps) - c.start;
    const f1 = a.end === undefined ? c.dur : fr(a.end, p.fps) - c.start;
    await ops([
      {
        op: 'setKeyframes',
        id: c.id,
        prop: 'scale',
        keyframes: [
          { f: Math.max(0, f0), v: a.from ?? 1, ease: 'linear' },
          { f: Math.min(c.dur, f1), v: a.to ?? 1.15, ease: a.ease ?? 'smooth' },
        ],
      },
    ]);
    return done('Zoom agregado.');
  },
);

const TEXT_INPUT = {
  text: z.string(),
  highlight: z.array(z.string()).optional().describe('palabras a resaltar con el color de acento'),
  preset: z.enum(['title', 'caption', 'lower']).optional(),
  animation: z.enum(['none', 'fade', 'pop', 'slide', 'bounce', 'typewriter']).optional(),
  position_y: z.number().optional().describe('0 arriba … 1 abajo'),
  size: z.number().optional().describe('tamaño en px del lienzo (títulos ~110, captions ~64)'),
  color: z.string().optional(),
  highlight_color: z.string().optional(),
  uppercase: z.boolean().optional(),
  font: z.string().optional().describe('familia tipográfica exacta, de list_fonts (incluidas o instaladas en el PC)'),
  weight: z.number().optional().describe('peso 100–900 (según lo que admita la fuente)'),
  italic: z.boolean().optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
  position_x: z.number().optional().describe('centro horizontal: 0 izquierda … 1 derecha (0.5 por defecto)'),
  box_width: z.number().optional().describe('ancho máximo de la caja de texto, fracción del lienzo (0.86 por defecto)'),
  letter_spacing: z.number().optional().describe('interletrado en em (-0.1 … 0.5)'),
  line_height: z.number().optional(),
  stroke_width: z.number().optional().describe('contorno en px (0 = sin contorno)'),
  stroke_color: z.string().optional(),
  shadow: z.number().optional().describe('sombra 0 … 1'),
  box_color: z.string().optional().describe('color de una caja de fondo detrás del texto; cadena vacía para quitarla'),
  box_opacity: z.number().optional(),
};

/** Campos opcionales de estilo (mismos nombres que la interfaz). */
function styleFields(a: any) {
  const t: any = {};
  if (a.font !== undefined) t.font = a.font;
  if (a.weight !== undefined) t.weight = a.weight;
  if (a.italic !== undefined) t.italic = a.italic;
  if (a.align !== undefined) t.align = a.align;
  if (a.position_x !== undefined) t.x = a.position_x;
  if (a.box_width !== undefined) t.width = a.box_width;
  if (a.letter_spacing !== undefined) t.letterSpacing = a.letter_spacing;
  if (a.line_height !== undefined) t.lineHeight = a.line_height;
  if (a.stroke_width !== undefined) t.strokeWidth = a.stroke_width;
  if (a.stroke_color !== undefined) t.strokeColor = a.stroke_color;
  if (a.shadow !== undefined) t.shadow = a.shadow;
  if (a.box_color !== undefined) t.background = a.box_color || null;
  if (a.box_opacity !== undefined) t.boxOpacity = a.box_opacity;
  return t;
}

server.registerTool(
  'list_fonts',
  { description: 'Lista las fuentes disponibles: las incluidas (con categoría y pesos) y las instaladas en el PC del usuario.', inputSchema: {} },
  async () => {
    const r = await fetch(`${API}/api/fonts/system`);
    const system: string[] = r.ok ? await r.json() : [];
    const included = FONTS.map((f) => `${f.family} · ${f.category} · pesos ${f.weights[0]}–${f.weights[1]}${f.italic ? ' · cursiva' : ''}`);
    const text = ['Incluidas:', ...included, '', `Instaladas en el PC (${system.length}):`, system.join(', ')].join('\n');
    return { content: [{ type: 'text' as const, text }] };
  },
);

server.registerTool(
  'add_text',
  { description: 'Agrega un título o texto en pantalla en la pista de textos.', inputSchema: { start: z.number(), duration: z.number(), ...TEXT_INPUT } },
  async (a) => {
    const p = await getProject();
    const preset = a.preset ?? 'title';
    await ops([
      {
        op: 'addText',
        start: fr(a.start, p.fps),
        dur: fr(a.duration, p.fps),
        text: {
          content: a.text,
          preset,
          highlight: a.highlight,
          anim: a.animation ?? 'pop',
          y: a.position_y ?? (preset === 'caption' ? 0.78 : preset === 'lower' ? 0.85 : 0.3),
          size: a.size ?? (preset === 'title' ? 120 : preset === 'caption' ? 66 : 54),
          color: a.color ?? '#ffffff',
          highlightColor: a.highlight_color ?? '#f0a040',
          uppercase: a.uppercase ?? preset === 'title',
          weight: preset === 'lower' ? 600 : 800,
          ...styleFields(a),
        },
      },
    ]);
    return done(`Agregué el texto «${a.text}».`);
  },
);

server.registerTool(
  'set_text',
  {
    description: 'Edita un texto existente.',
    inputSchema: { clip_id: z.string(), ...Object.fromEntries(Object.entries(TEXT_INPUT).map(([k, v]) => [k, (v as any).optional()])) } as any,
  },
  async (a: any) => {
    const t: any = {};
    if (a.text !== undefined) t.content = a.text;
    if (a.highlight !== undefined) t.highlight = a.highlight;
    if (a.preset !== undefined) t.preset = a.preset;
    if (a.animation !== undefined) t.anim = a.animation;
    if (a.position_y !== undefined) t.y = a.position_y;
    if (a.size !== undefined) t.size = a.size;
    if (a.color !== undefined) t.color = a.color;
    if (a.highlight_color !== undefined) t.highlightColor = a.highlight_color;
    if (a.uppercase !== undefined) t.uppercase = a.uppercase;
    Object.assign(t, styleFields(a));
    await ops([{ op: 'updateClips', ids: [a.clip_id], patch: { text: t } }]);
    return done('Texto editado.');
  },
);

const GRAPHIC_INPUT = {
  text: z.string().optional().describe('texto principal: etiqueta del contador/progreso, la frase de la cita, la línea de la tarjeta (vacío en barras, lista, comparación y fondo)'),
  title: z.string().optional().describe('encabezado (barras, lista, tarjeta, comparación) o autor de la cita'),
  value: z.number().optional().describe('contador: valor final; progreso: porcentaje 0–100'),
  from: z.number().optional().describe('contador: valor inicial (0 por defecto)'),
  prefix: z.string().optional().describe('antes del número, p. ej. «$»'),
  suffix: z.string().optional().describe('después del número, p. ej. «%», « h», «+»'),
  decimals: z.number().optional(),
  items: z
    .array(z.object({ label: z.string(), value: z.number().optional(), icon: z.string().optional() }))
    .optional()
    .describe('barras: etiqueta + valor; lista: puntos (icon opcional en vez del número); comparación: exactamente 2 lados (label, value, icon)'),
  icon: z.string().optional().describe('tarjeta: icono de lucide.dev en PascalCase (Rocket, Zap, Clock, TrendingUp, Users, DollarSign, Lightbulb, Target, Trophy, Heart, Star, Check, MapPin, Globe…)'),
  accent: z.string().optional().describe('color de acento (#rrggbb); por defecto el de resaltado'),
  pattern: z.enum(['gradient', 'blobs', 'grid', 'dots', 'rays']).optional().describe('fondo: dibujo animado'),
  color2: z.string().optional().describe('fondo: segundo color'),
  speed: z.number().optional().describe('segundos que dura la animación de entrada (1.2 por defecto)'),
};

/** Campos de infografía que vienen en los argumentos */
function graphicFields(a: any) {
  const g: any = {};
  for (const k of ['title', 'value', 'from', 'prefix', 'suffix', 'decimals', 'items', 'icon', 'accent', 'pattern', 'color2', 'speed']) if (a[k] !== undefined) g[k] = a[k];
  return g;
}

server.registerTool(
  'add_graphic',
  {
    description:
      'Agrega una infografía animada: counter (número que sube), bars (barras comparando valores), list (puntos que aparecen uno a uno), progress (anillo con %), quote (cita con autor), card (icono + encabezado + línea), compare (A contra B, antes/después) o background (fondo animado a pantalla completa, para videos sin grabación o pausas entre partes; va en su propia pista «Fondo», debajo de los textos, y TAPA el video que haya debajo). ' +
      'Es un clip de texto: se posiciona, se anima y se estiliza como un texto (position_y, size —la unidad de todo el gráfico—, color, font, animation…). En el fondo, `color` es el color base y highlight_color/color2 los acentos. ' +
      'Las infografías no pisan otros textos: se colocan en una pista libre.',
    inputSchema: { kind: z.enum(['counter', 'bars', 'list', 'progress', 'quote', 'card', 'compare', 'background']), start: z.number(), duration: z.number(), ...GRAPHIC_INPUT, ...TEXT_INPUT, text: GRAPHIC_INPUT.text } as any,
  },
  async (a: any) => {
    const p = await getProject();
    const preset = GRAPHIC_PRESETS.find((x) => x.kind === a.kind)!;
    const base = preset.text;
    const t: any = { ...base, content: a.text ?? '', graphic: { kind: a.kind, ...(a.kind === 'background' ? { pattern: 'blobs', color2: base.graphic?.color2 } : {}), ...graphicFields(a) } };
    if (a.highlight !== undefined) t.highlight = a.highlight;
    if (a.animation !== undefined) t.anim = a.animation;
    if (a.position_y !== undefined) t.y = a.position_y;
    if (a.size !== undefined) t.size = a.size;
    if (a.color !== undefined) t.color = a.color;
    if (a.highlight_color !== undefined) t.highlightColor = a.highlight_color;
    if (a.uppercase !== undefined) t.uppercase = a.uppercase;
    Object.assign(t, styleFields(a));
    await ops([{ op: 'addText', start: fr(a.start, p.fps), dur: fr(a.duration, p.fps), text: t }]);
    return done(`Agregué la infografía ${a.kind}.`);
  },
);

server.registerTool(
  'set_graphic',
  {
    description: 'Cambia los datos de una infografía existente (los mismos campos que add_graphic). Para su posición, tamaño, colores o fuente usa set_text.',
    inputSchema: { clip_id: z.string(), ...GRAPHIC_INPUT },
  },
  async (a: any) => {
    const patch: any = { graphic: graphicFields(a) };
    if (a.text !== undefined) patch.content = a.text;
    await ops([{ op: 'updateClips', ids: [a.clip_id], patch: { text: patch } }]);
    return done('Infografía editada.');
  },
);

server.registerTool(
  'add_media_clip',
  {
    description: 'Inserta un medio importado (b-roll, música, imagen) en el timeline. source_start/source_end en segundos de la fuente. Sobrescribe lo que haya en esa pista.',
    inputSchema: { media_id: z.string(), start: z.number(), track_id: z.string().optional(), source_start: z.number().optional(), source_end: z.number().optional() },
  },
  async (a) => {
    const p = await getProject();
    await ops([{ op: 'addMediaClip', mediaId: a.media_id, start: fr(a.start, p.fps), trackId: a.track_id, sourceIn: a.source_start, sourceOut: a.source_end }]);
    return done('Clip insertado.');
  },
);

server.registerTool(
  'set_aspect',
  { description: 'Cambia el formato del video.', inputSchema: { aspect: z.enum(['9:16', '16:9', '1:1', '4:5']) } },
  async ({ aspect }) => {
    await ops([{ op: 'setAspect', aspect }]);
    return done(`Formato ${aspect}.`);
  },
);

server.registerTool(
  'list_styles',
  { description: 'Lista los estilos de edición disponibles (incluidos y del usuario) con lo que define cada uno y su receta.', inputSchema: {} },
  async () => {
    const r = await fetch(`${API}/api/styles`);
    const list: EditStyle[] = r.ok ? await r.json() : [];
    const lines = list.map(
      (st) => `- ${st.id} «${st.name}»${st.builtIn ? ' (incluido)' : ''}: ${st.description ?? ''} · define: ${styleParts(st).join(', ') || 'nada'}${st.recipe ? ` · receta: ${st.recipe}` : ''}`,
    );
    return text(lines.join('\n') || 'No hay estilos.');
  },
);

server.registerTool(
  'apply_style',
  {
    description:
      'Aplica un estilo al proyecto: tipografía de los textos, look de color, transiciones en los cortes, zooms de énfasis y/o subtítulos. ' +
      'Con parts eliges qué partes aplicar (por defecto todas las que define el estilo). No corta nada: el ritmo de la receta lo haces tú con las otras herramientas.',
    inputSchema: {
      style_id: z.string(),
      parts: z.array(z.enum(['text', 'captions', 'color', 'transitions', 'zoom'])).optional(),
    },
  },
  async (a) => {
    const r = await fetch(`${API}/api/styles`);
    const st = ((await r.json()) as EditStyle[]).find((x) => x.id === a.style_id);
    if (!st) throw new Error('Estilo no encontrado (usa list_styles)');
    const p = await getProject();
    const parts = a.parts?.length ? a.parts : styleParts(st);
    await ops([{ op: 'setStyle', styleId: st.id }, ...styleOps(p, st, parts)]);
    return done(`Apliqué «${st.name}»: ${parts.join(', ')}.`);
  },
);

server.registerTool(
  'add_captions',
  {
    description:
      'Crea (o rehace) los subtítulos a partir de la transcripción, en una pista «Subtítulos». Usa el estilo activo si lo hay. ' +
      'max_words = palabras por subtítulo (2–3 para reels, 5–7 para horizontal); karaoke resalta la palabra que se dice.',
    inputSchema: { max_words: z.number().optional(), karaoke: z.boolean().optional(), position_y: z.number().optional() },
  },
  async (a) => {
    const p = await getProject();
    const r = await fetch(`${API}/api/styles`);
    const st = p.styleId ? ((await r.json()) as EditStyle[]).find((x) => x.id === p.styleId) : undefined;
    const chunks = captionChunks(p, a.max_words ?? st?.captions?.maxWords ?? 3);
    if (!chunks.length) throw new Error('No hay voz transcrita en el timeline');
    const karaoke = a.karaoke ?? st?.captions?.karaoke ?? true;
    await ops([
      {
        op: 'setCaptions',
        chunks: karaoke ? chunks : chunks.map(({ karaoke: _k, ...c }) => c),
        text: { ...st?.text?.caption, preset: 'caption', y: a.position_y ?? st?.captions?.y ?? 0.75 },
      },
    ]);
    return done(`Creé ${chunks.length} subtítulos.`);
  },
);

server.registerTool(
  'get_beats',
  {
    description:
      'Golpes del ritmo de la música del timeline (segundos del timeline), con BPM y cuáles son fuertes (inicio de compás). ' +
      'Úsalo para cortar al ritmo: corta o empieza clips justo en los golpes (los fuertes para cambios grandes).',
    inputSchema: { start: z.number().optional(), end: z.number().optional() },
  },
  async (a) => {
    let p = await getProject();
    const used = new Set(p.clips.filter((c) => c.kind === 'audio' || c.kind === 'video').map((c) => c.mediaId));
    for (const m of p.media.filter((x) => used.has(x.id) && x.hasAudio && x.kind === 'audio' && !x.beats)) {
      await api(`/media/${m.id}/beats`, { method: 'POST', body: '{}' }).catch(() => undefined);
    }
    p = await getProject();
    const beats = timelineBeats(p).filter((b) => (a.start == null || b.f >= fr(a.start, p.fps)) && (a.end == null || b.f <= fr(a.end, p.fps)));
    if (!beats.length) return text('No hay golpes detectados: pon música en una pista de audio.');
    const bpm = p.media.filter((m) => m.bpm).map((m) => `${m.name}: ${m.bpm} BPM`).join(', ');
    const list = beats.slice(0, 400).map((b) => `${s(b.f, p.fps)}${b.strong ? '*' : ''}`).join(' ');
    return text(`${bpm}\nGolpes (s, * = fuerte): ${list}${beats.length > 400 ? ` … (${beats.length} en total)` : ''}`);
  },
);

server.registerTool(
  'normalize_audio',
  {
    description: 'Empareja el volumen de todos los clips con sonido según su sonoridad real (LUFS). Objetivo típico: -14 redes, -16 podcast. La música queda 8 dB debajo si hay voz.',
    inputSchema: { target_lufs: z.number().optional() },
  },
  async (a) => {
    const r = await api<{ clips: number; missing: string[] }>('/audio/normalize', { method: 'POST', body: JSON.stringify({ target: a.target_lufs ?? -14 }) });
    return done(`Normalicé ${r.clips} clips a ${a.target_lufs ?? -14} LUFS.${r.missing.length ? ` Sin medir aún: ${r.missing.join(', ')}.` : ''}`);
  },
);

server.registerTool(
  'duck_music',
  {
    description: 'Baja la música automáticamente mientras alguien habla (keyframes de volumen con rampas suaves). amount_db negativo, típico -10 a -16. remove=true lo quita.',
    inputSchema: { amount_db: z.number().optional(), remove: z.boolean().optional() },
  },
  async (a) => {
    const r = await api<{ clips: number }>('/audio/duck', { method: 'POST', body: JSON.stringify({ amount: a.remove ? null : (a.amount_db ?? -12) }) });
    return done(a.remove ? 'Quité el ducking.' : `Música bajo la voz en ${r.clips} clip(s) (${a.amount_db ?? -12} dB).`);
  },
);

server.registerTool(
  'clean_voice',
  {
    description: 'Limpia la voz de un medio (reduce ruido de fondo, graves molestos y eses; compacta la dinámica). Afecta a todos los clips de ese medio. on=false vuelve al original.',
    inputSchema: { media_id: z.string(), on: z.boolean().optional() },
  },
  async (a) => {
    await api(`/media/${a.media_id}/clean`, { method: 'POST', body: JSON.stringify({ on: a.on !== false }) });
    return text(a.on === false ? 'Volví al audio original.' : 'Voz limpia activada.');
  },
);

server.registerTool(
  'list_voices',
  { description: 'Voces de ElevenLabs disponibles en la cuenta del usuario (id, nombre y rasgos).', inputSchema: {} },
  async () => {
    const r = await fetch(`${API}/api/gen/voices`);
    const j = await r.json();
    if (!r.ok) throw new Error(j.error ?? 'No se pudieron leer las voces');
    return text((j as { id: string; name: string; labels: string }[]).map((v) => `- ${v.id} «${v.name}» ${v.labels}`).join('\n'));
  },
);

server.registerTool(
  'generate_audio',
  {
    description:
      'Genera audio con ElevenLabs y lo coloca en el timeline (en una pista Voz, Música o SFX libre). GASTA CRÉDITOS del usuario: úsalo solo si lo pidió. ' +
      'kind=voice: locuta `text` (voice_id de list_voices; model eleven_multilingual_v2 por defecto o eleven_v3 para más expresividad). ' +
      'kind=music: `text` describe la música (género, ánimo, instrumentos, tempo; sin letras si no se pide); seconds 10–300. ' +
      'kind=sfx: `text` describe el efecto en inglés para mejores resultados (p. ej. "fast whoosh transition"); seconds 0.5–22. ' +
      'at = segundo del timeline donde empieza.',
    inputSchema: {
      kind: z.enum(['voice', 'music', 'sfx']),
      text: z.string(),
      at: z.number(),
      seconds: z.number().optional(),
      voice_id: z.string().optional(),
      model: z.string().optional(),
    },
  },
  async (a) => {
    const p = await getProject();
    const r = await api<{ mediaId: string; clipId?: string }>('/generate', {
      method: 'POST',
      body: JSON.stringify({ kind: a.kind, text: a.text, seconds: a.seconds, voiceId: a.voice_id, model: a.model, at: fr(a.at, p.fps), author: 'claude', runId: RUN }),
    });
    return done(`Generé ${a.kind === 'voice' ? 'la voz' : a.kind === 'music' ? 'la música' : 'el efecto'} (medio ${r.mediaId}, clip ${r.clipId ?? '—'}) en ${a.at.toFixed(2)} s.`);
  },
);

// ---------------------------------------------------------------- 3D con Blender

const R3D_COMMON = {
  at: z.number().optional().describe('segundo del timeline donde se coloca (por defecto 0); usa -1 para solo añadirlo a Medios sin colocarlo'),
  seconds: z.number().optional().describe('duración del render en segundos (por defecto 5; máx. 60)'),
  transparent: z.boolean().optional().describe('fondo transparente para ponerlo encima del video (por defecto true)'),
  background: z.string().optional().describe('color de fondo #rrggbb si transparent=false'),
  engine: z.enum(['eevee', 'cycles']).optional().describe('eevee (rápido, por defecto) o cycles (realista, más lento, con GPU)'),
  quality: z.enum(['draft', 'final']).optional().describe('draft = mitad de resolución para probar rápido'),
  label: z.string().optional(),
};
const R3D_LOOK = {
  intro: z.enum(['pop', 'spin', 'flip', 'rise', 'none']).optional().describe('entrada: pop (crece con rebote), spin (gira al entrar), flip, rise (sube), none'),
  motion: z.enum(['turntable', 'float', 'swing', 'slow', 'none']).optional().describe('movimiento continuo: turntable (una vuelta completa, empalma en bucle), float (flota), swing (oscila), slow (gira despacio), none'),
  lighting: z.enum(['studio', 'soft', 'dramatic', 'neon', 'none']).optional(),
  angle: z.enum(['front', 'three_quarter', 'side', 'low', 'top']).optional().describe('ángulo de cámara'),
  accent: z.string().optional().describe('color de acento #rrggbb (luces neón y modelos sin material)'),
};

async function render3d(body: Record<string, unknown>, what: string) {
  const p = await getProject();
  const at = typeof body.at === 'number' ? (body.at < 0 ? undefined : fr(body.at as number, p.fps)) : 0;
  const job = await api<{ id: string; frames: number }>('/render3d', { method: 'POST', body: JSON.stringify({ ...body, at, author: 'claude', runId: RUN }) });
  // render, conversión e importación (en el panel se ve el progreso); se consulta hasta que acaba
  const t0 = Date.now();
  for (;;) {
    await new Promise((r) => setTimeout(r, 2000));
    const j = await api<{ status: string; error?: string; mediaId?: string; clipId?: string; frame: number; frames: number; log?: string }>(`/render3d/${job.id}`);
    if (j.status === 'done') return done(`${what}: render 3D listo (medio ${j.mediaId}${j.clipId ? `, clip ${j.clipId}` : ''}). Míralo con get_frames.`);
    if (j.status === 'error') throw new Error(`${j.error ?? 'El render 3D falló'}${j.log ? `\n${j.log}` : ''}`);
    if (j.status === 'cancelled') return text('El usuario canceló el render 3D.');
    if (Date.now() - t0 > 40 * 60_000) return text(`El render sigue (${j.frame}/${j.frames} fotogramas, trabajo ${job.id}); aparecerá en el timeline al terminar.`);
  }
}

server.registerTool(
  'blender_status',
  {
    description: '¿Está Blender disponible para renders 3D? Devuelve la ruta y la versión. Llama a esto antes de la primera herramienta 3D.',
    inputSchema: {},
  },
  async () => {
    const r = await (await fetch(`${API}/api/blender`)).json();
    return text(r.found ? `Blender encontrado: ${r.path}${r.version ? ` (versión ${r.version})` : ''}.` : 'Blender no está instalado o no lo encuentro. Pide al usuario que lo instale (blender.org, gratis) o que indique la ruta en Generar → 3D.');
  },
);

server.registerTool(
  'find_3d_models',
  {
    description: 'Busca modelos 3D (.glb .gltf .obj .fbx .stl .ply .usdz .blend) en las carpetas habituales del usuario (Descargas, Escritorio, Documentos, Objetos 3D) y los ya usados en el proyecto. Úsalo cuando el usuario mencione un modelo sin dar la ruta.',
    inputSchema: { query: z.string().optional().describe('texto que debe aparecer en el nombre del archivo') },
  },
  async (a) => {
    const r = await (await fetch(`${API}/api/blender/models?q=${encodeURIComponent(a.query ?? '')}&project=${PID}`)).json();
    if (!r.length) return text('No encontré modelos 3D. Pide al usuario la ruta del archivo o que lo elija en Generar → 3D.');
    return text(r.map((m: { path: string; size: number; mtime: number }) => `- ${m.path} (${(m.size / 1e6).toFixed(1)} MB, ${new Date(m.mtime).toISOString().slice(0, 10)})`).join('\n'));
  },
);

server.registerTool(
  'render_3d_model',
  {
    description:
      'Importa un modelo 3D con Blender, lo centra, encuadra la cámara, lo ilumina, lo anima y lo coloca como clip de video (con fondo transparente por defecto, en una pista «3D» encima del video). ' +
      'Tarda de segundos a unos minutos. Formatos: .glb .gltf .obj .fbx .stl .ply .usd/.usdz .blend (con .blend se añaden sus objetos; para renderizarlo con su propia cámara usa render_blend_file). ' +
      'Los modelos sin material reciben uno del color de acento. floor=true añade la sombra en el suelo (solo con engine=cycles).',
    inputSchema: {
      path: z.string().describe('ruta absoluta al modelo'),
      ...R3D_COMMON,
      ...R3D_LOOK,
      floor: z.boolean().optional(),
      reverse: z.boolean().optional().describe('girar en sentido contrario'),
      still: z.boolean().optional().describe('una imagen fija en vez de video'),
    },
  },
  async (a) => render3d({ mode: 'model', ...a }, 'Modelo 3D'),
);

server.registerTool(
  'render_3d_title',
  {
    description:
      'Título en 3D real (letras extruidas y biseladas) renderizado con Blender y colocado como clip de video transparente. ' +
      'finish: gloss, matte, metal, chrome o neon (brilla con su color). font: una fuente incluida (Anton, Bebas Neue, Poppins, Archivo Black…) o una del sistema. Admite saltos de línea.',
    inputSchema: {
      text: z.string(),
      color: z.string().optional().describe('#rrggbb'),
      finish: z.enum(['gloss', 'matte', 'metal', 'chrome', 'neon']).optional(),
      font: z.string().optional(),
      ...R3D_COMMON,
      ...R3D_LOOK,
    },
  },
  async (a) => render3d({ mode: 'title', ...a }, 'Título 3D'),
);

server.registerTool(
  'render_blender_script',
  {
    description:
      'Renderiza una escena 3D que TÚ escribes en Python (bpy, Blender 4–5) y la coloca como clip de video. La escena ya está vacía y configurada: tamaño del proyecto, fps, ' +
      'fotogramas 1..FRAMES, PNG con transparencia si transparent=true, motor EEVEE (o Cycles). Variables: W, H, FPS, FRAMES, SECONDS, ACCENT (RGBA lineal), ASSETS (nombre de medio → ruta). ' +
      'Ayudas: material(color_hex, roughness, metallic, emission) · add_text(body, font_path, extrude, bevel, size) · import_model(path) → objetos · normalize(objs, size) → (pivote, radio, z_suelo) · ' +
      'frame_camera(radius, angle|(az,el), target, lens) · lights(style, radius) · area_light(name, az, el, dist, power, size, color) · set_world(scene, rgba, strength) · look_at(obj, target) · ' +
      'animate(obj, fn(t, f)) (fn cambia el objeto en cada fotograma; t de 0 a 1) · motion(pivote, intro, loop, radius) · ease_out_cubic, ease_in_out, ease_out_back · log(msg). ' +
      'Si no pones cámara o luces, se añaden solas. Si el script falla recibes el Traceback: corrígelo y vuelve a llamar. Prueba primero con quality=draft y seconds cortos.',
    inputSchema: {
      code: z.string().describe('código Python que construye y anima la escena (no llames a render)'),
      ...R3D_COMMON,
      lighting: z.enum(['studio', 'soft', 'dramatic', 'neon', 'none']).optional().describe('luces automáticas si el script no pone ninguna'),
      accent: z.string().optional(),
      still: z.boolean().optional(),
    },
  },
  async (a) => render3d({ mode: 'script', ...a }, 'Escena 3D'),
);

server.registerTool(
  'render_blend_file',
  {
    description:
      'Renderiza un archivo .blend del usuario tal cual (su cámara, luces, materiales y animación) y lo coloca como clip. Por defecto usa el tamaño y los fotogramas del archivo; ' +
      'override_size/override_frames los cambian por los del proyecto y `seconds`. transparent=true quita el fondo del mundo.',
    inputSchema: {
      path: z.string(),
      override_size: z.boolean().optional(),
      override_frames: z.boolean().optional(),
      ...R3D_COMMON,
    },
  },
  async (a) => render3d({ mode: 'blend', ...a }, 'Render del .blend'),
);

server.registerTool(
  'set_effects',
  {
    description:
      'Efectos de imagen en clips de video/imagen: vignette, grain, sharpen, mono (blanco y negro), todos 0..1 (0 quita). ' +
      'mask: máscara en coordenadas del cuadro 0..1 (x,y = centro; w,h = tamaño; feather 0..1; invert muestra lo de fuera), o "none" para quitarla. ' +
      'Lo enmascarado deja ver las pistas de abajo: sirve para pantalla dividida o imagen en imagen.',
    inputSchema: {
      clip_ids: z.array(z.string()),
      vignette: z.number().optional(),
      grain: z.number().optional(),
      sharpen: z.number().optional(),
      mono: z.number().optional(),
      mask: z
        .union([
          z.literal('none'),
          z.object({ shape: z.enum(['rect', 'ellipse']), x: z.number(), y: z.number(), w: z.number(), h: z.number(), feather: z.number().optional(), invert: z.boolean().optional() }),
        ])
        .optional(),
    },
  },
  async (a) => {
    const fx: Record<string, unknown> = {};
    for (const k of ['vignette', 'grain', 'sharpen', 'mono'] as const) if (a[k] !== undefined) fx[k] = a[k] ? Math.max(0, Math.min(1, a[k]!)) : null;
    if (a.mask === 'none') fx.mask = null;
    else if (a.mask) fx.mask = { feather: 0.05, invert: false, ...a.mask };
    await ops([{ op: 'updateClips', ids: a.clip_ids, patch: { fx } as any }]);
    return done(`Efectos aplicados a ${a.clip_ids.length} clip(s).`);
  },
);

server.registerTool(
  'apply_lut',
  {
    description: 'Aplica un LUT .cube de la biblioteca del usuario a un medio de video (todas sus apariciones), o lo quita con name="none". Sin name lista los LUTs disponibles. Tarda unos segundos (GPU).',
    inputSchema: { media_id: z.string().optional(), name: z.string().optional() },
  },
  async (a) => {
    const luts: string[] = await (await fetch(`${API}/api/luts`)).json();
    if (!a.media_id || !a.name) return text(luts.length ? `LUTs: ${luts.join(', ')}` : 'El usuario no ha importado LUTs (Efectos → Importar .cube).');
    await api(`/media/${a.media_id}/lut`, { method: 'POST', body: JSON.stringify({ name: a.name === 'none' ? null : a.name }) });
    return text(a.name === 'none' ? 'LUT quitado.' : `LUT «${a.name}» aplicado.`);
  },
);

const RUNCTX = () => ({ author: 'claude', runId: RUN });
const post = (path: string, body: object, method = 'POST') => api(path, { method, body: JSON.stringify({ ...body, ...RUNCTX() }) });
const WHEEL = z.object({ x: z.number().min(-1).max(1), y: z.number().min(-1).max(1), l: z.number().min(-1).max(1) });

server.registerTool(
  'color_grade',
  {
    description:
      'Corrección de color estilo DaVinci en clips de video/imagen. preset: ' +
      GRADE_PRESETS.map((g) => `"${g.n}"`).join(', ') +
      '. O ruedas lift (sombras), gamma (medios), gain (luces): x,y en -1..1 empujan el tono (arriba=rojo, derecha-abajo=verde 120°, izquierda-abajo=azul 240°, en sentido horario), l en -1..1 la luminancia. ' +
      'curves: puntos [entrada, salida] 0..1 para m (maestra), r, g, b. reset=true lo quita todo.',
    inputSchema: {
      clip_ids: z.array(z.string()),
      preset: z.string().optional(),
      lift: WHEEL.optional(),
      gamma: WHEEL.optional(),
      gain: WHEEL.optional(),
      curves: z.object({ m: z.array(z.tuple([z.number(), z.number()])).optional(), r: z.array(z.tuple([z.number(), z.number()])).optional(), g: z.array(z.tuple([z.number(), z.number()])).optional(), b: z.array(z.tuple([z.number(), z.number()])).optional() }).optional(),
      reset: z.boolean().optional(),
    },
  },
  async (a) => {
    const list: Op[] = [];
    if (a.reset || a.preset) list.push({ op: 'updateClips', ids: a.clip_ids, patch: { grade: null } });
    if (a.preset) {
      const g = GRADE_PRESETS.find((x) => x.n.toLowerCase() === a.preset!.toLowerCase());
      if (!g) return text(`No existe ese look. Disponibles: ${GRADE_PRESETS.map((x) => x.n).join(', ')}`);
      list.push({ op: 'updateClips', ids: a.clip_ids, patch: { grade: g.g } });
    }
    const patch: Record<string, unknown> = {};
    for (const k of ['lift', 'gamma', 'gain'] as const) if (a[k]) patch[k] = a[k];
    if (a.curves) patch.curves = a.curves;
    if (Object.keys(patch).length) list.push({ op: 'updateClips', ids: a.clip_ids, patch: { grade: patch } });
    if (!list.length) return text('No indicaste ningún cambio.');
    await ops(list);
    return done(a.reset ? 'Corrección de color quitada.' : 'Color corregido.');
  },
);

server.registerTool(
  'chroma_key',
  {
    description: 'Croma (pantalla verde o azul) en clips de video/imagen: lo recortado deja ver las pistas de abajo. color "none" lo quita. tolerance, softness, spill en 0..1.',
    inputSchema: { clip_ids: z.array(z.string()), color: z.enum(['green', 'blue', 'none']), tolerance: z.number().optional(), softness: z.number().optional(), spill: z.number().optional() },
  },
  async (a) => {
    const chroma = a.color === 'none' ? null : { ...DEFAULT_CHROMA, color: a.color, ...(a.tolerance !== undefined && { tolerance: a.tolerance }), ...(a.softness !== undefined && { softness: a.softness }), ...(a.spill !== undefined && { spill: a.spill }) };
    await ops([{ op: 'updateClips', ids: a.clip_ids, patch: { fx: { chroma } } }]);
    return done(chroma ? 'Croma aplicado.' : 'Croma quitado.');
  },
);

server.registerTool(
  'speed_ramp',
  {
    description:
      'Rampa de velocidad en un clip de video (se acelera y frena dentro del plano; el sonido se acelera/frena igual sin cambiar el tono, salvo audio=false; el clip cambia su duración y los clips siguientes de la pista se desplazan). ' +
      'preset: ' + RAMP_PRESETS.map((r) => `"${r.id}" (${r.desc})`).join(', ') + '; o points: [[t 0..1 del clip resultante, velocidad 0.1..10], ...]; o preset "none" para quitarla. Tarda unos segundos.',
    inputSchema: { clip_id: z.string(), preset: z.string().optional(), points: z.array(z.tuple([z.number(), z.number()])).optional(), audio: z.boolean().optional() },
  },
  async (a) => {
    if (a.preset === 'none') {
      await post(`/clips/${a.clip_id}/ramp`, {}, 'DELETE');
      return done('Rampa quitada.');
    }
    const pr = RAMP_PRESETS.find((r) => r.id === a.preset || r.n.toLowerCase() === (a.preset ?? '').toLowerCase());
    const points = a.points ?? pr?.points;
    if (!points) return text(`Indica preset (${RAMP_PRESETS.map((r) => r.id).join(', ')}) o points.`);
    const r = await post(`/clips/${a.clip_id}/ramp`, { preset: pr?.n ?? 'Personalizada', points, audio: a.audio !== false });
    const p = await getProject();
    return done(`Rampa aplicada; el clip dura ahora ${s(r.dur, p.fps)} s.`);
  },
);

server.registerTool(
  'stabilize',
  {
    description: 'Estabiliza un video movido (todas sus apariciones). strength 0..1 (0.25 suave, 0.5 media, 0.85 fuerte); recorta un poco el borde. strength=0 vuelve al original. Se procesa en segundo plano (unos segundos por cada segundo de video 4K).',
    inputSchema: { media_id: z.string(), strength: z.number().min(0).max(1) },
  },
  async (a) => {
    if (!a.strength) {
      await post(`/media/${a.media_id}/unstabilize`, {});
      return done('Vuelve a usarse el video original.');
    }
    await post(`/media/${a.media_id}/stabilize`, { strength: a.strength });
    return text('Estabilizando en segundo plano: los clips cambiarán a la versión estable al terminar.');
  },
);

server.registerTool(
  'follow',
  {
    description:
      'Hace que un texto/sticker/imagen siga a la cara (target "face") o a la persona ("person") del video que tiene debajo, conservando su distancia en el primer fotograma. scale=true también crece y encoge con ella. stop=true deja de seguir. ' +
      'Con what="mask" y un clip de VIDEO, es su máscara la que sigue a la cara/persona de ese video (si no tiene máscara se crea una elipse suave alrededor de la cara; útil para difuminar o resaltar a alguien). ' +
      'Detecta caras lejanas; si no ve la cara, sigue la cabeza por la silueta. La primera vez analiza el video (unos segundos).',
    inputSchema: { clip_id: z.string(), what: z.enum(['clip', 'mask']).optional(), target: z.enum(['face', 'person']).optional(), scale: z.boolean().optional(), stop: z.boolean().optional() },
  },
  async (a) => {
    const route = a.what === 'mask' ? 'mask-follow' : 'follow';
    if (a.stop) {
      await post(`/clips/${a.clip_id}/${route}`, {}, 'DELETE');
      return done('Ya no sigue a nadie.');
    }
    const r = await post(`/clips/${a.clip_id}/${route}`, { target: a.target ?? 'face', scale: a.what === 'mask' ? a.scale !== false : !!a.scale });
    return done(`${a.what === 'mask' ? 'La máscara sigue' : 'Sigue'} a ${r.target === 'face' ? 'la cara' : 'la persona'}.`);
  },
);

server.registerTool(
  'add_sticker',
  {
    description: 'Agrega un sticker de emoji animado. x, y en 0..1 del cuadro; size en px (220 por defecto); loop: ' + STICKER_LOOPS.map((l) => l.id).join(', ') + '. Luego puedes usar follow para pegarlo a una cara.',
    inputSchema: { emoji: z.string(), at: z.number().describe('segundo del timeline'), duration: z.number().optional(), x: z.number().optional(), y: z.number().optional(), size: z.number().optional(), loop: z.enum(['none', 'wiggle', 'float', 'pulse', 'spin', 'shake']).optional() },
  },
  async (a) => {
    const p = await getProject();
    const text0 = { ...STICKER_TEXT(a.emoji, a.loop ?? 'wiggle'), ...(a.x !== undefined && { x: a.x }), ...(a.y !== undefined && { y: a.y }), ...(a.size && { size: a.size }) };
    await ops([{ op: 'addTemplate', start: fr(a.at, p.fps), name: `Sticker ${a.emoji}`, items: [{ at: 0, dur: fr(a.duration ?? 2.5, p.fps), text: text0 }] }]);
    return done(`Sticker ${a.emoji} agregado.`);
  },
);

server.registerTool(
  'add_text_template',
  {
    description: 'Agrega una plantilla de texto animado (puede tener varias piezas): ' + TEMPLATES.map((t) => `"${t.id}" (${t.desc}, ${t.items.length} pieza${t.items.length > 1 ? 's' : ''})`).join(', ') + '. texts reemplaza el contenido de cada pieza en orden.',
    inputSchema: { template: z.string(), at: z.number().describe('segundo del timeline'), texts: z.array(z.string()).optional() },
  },
  async (a) => {
    const t = TEMPLATES.find((x) => x.id === a.template);
    if (!t) return text(`No existe. Plantillas: ${TEMPLATES.map((x) => x.id).join(', ')}`);
    const p = await getProject();
    const k = p.fps / 30;
    const items = t.items.map((it, i) => ({ at: Math.round(it.at * k), dur: Math.round(it.dur * k), text: { ...it.text, ...(a.texts?.[i] && { content: a.texts[i] }) } }));
    await ops([{ op: 'addTemplate', start: fr(a.at, p.fps), name: `Plantilla ${t.n}`, items }]);
    return done(`Plantilla «${t.n}» agregada.`);
  },
);

server.registerTool(
  'multicam',
  {
    description:
      'Multicámara. action "sync": alinea por el audio los clip_ids (uno por cámara), pone cada uno en su pista y crea el grupo (el audio de los demás ángulos queda silenciado). ' +
      '"cuts": fija los cortes [{at: segundo, camera: número 1..N}]. "auto": cortes automáticos a la cámara cuyo micrófono suena más (min_shot segundos). "remove": deshace el grupo.',
    inputSchema: {
      action: z.enum(['sync', 'cuts', 'auto', 'remove']),
      clip_ids: z.array(z.string()).optional(),
      cuts: z.array(z.object({ at: z.number(), camera: z.number().int().min(1) })).optional(),
      min_shot: z.number().optional(),
    },
  },
  async (a) => {
    if (a.action === 'sync') {
      const r = await post('/multicam/sync', { clipIds: a.clip_ids ?? [], group: true });
      return done(`Sincronizado. Desfases: ${r.results.map((x: any) => `${x.clipId} ${x.offset.toFixed(2)} s (confianza ${x.confidence})`).join('; ')}.`);
    }
    if (a.action === 'auto') {
      const r = await post('/multicam/auto', { minShot: a.min_shot ?? 2 });
      return done(`${r.cuts} cortes automáticos.`);
    }
    const p = await getProject();
    if (a.action === 'remove') {
      await ops([{ op: 'setMulticam', multicam: null }]);
      return done('Multicámara deshecha.');
    }
    if (!p.multicam) return text('Primero sincroniza (action "sync").');
    const mc = p.multicam;
    const cuts = (a.cuts ?? []).map((c) => ({ f: fr(c.at, p.fps), trackId: mc.trackIds[c.camera - 1] })).filter((c) => c.trackId);
    if (!cuts.length || cuts[0].f > 0) cuts.unshift({ f: 0, trackId: mc.cuts[0]?.trackId ?? mc.trackIds[0] });
    await ops([{ op: 'setMulticam', multicam: { trackIds: mc.trackIds, cuts } }]);
    return done(`${cuts.length - 1} cortes de cámara.`);
  },
);

server.registerTool(
  'set_background',
  {
    description:
      'Fondo con IA para un medio de video (todas sus apariciones): mode "blur" desenfoca lo que hay detrás de las personas (amount 0-1, 0.6 por defecto), "remove" lo quita y deja ver las pistas de abajo (pon debajo una imagen, video o color), "none" lo deja como estaba. Se procesa en segundo plano (unos segundos por cada 10 s de video).',
    inputSchema: { media_id: z.string(), mode: z.enum(['blur', 'remove', 'none']), amount: z.number().min(0).max(1).optional() },
  },
  async (a) => {
    await api(`/media/${a.media_id}/background`, { method: 'POST', body: JSON.stringify({ mode: a.mode === 'none' ? null : a.mode, amount: a.amount }) });
    return text(a.mode === 'none' ? 'Fondo normal.' : `Procesando: fondo ${a.mode === 'blur' ? 'desenfocado' : 'quitado'}. Aparecerá en el visor en cuanto termine.`);
  },
);

server.registerTool(
  'set_transition',
  {
    description:
      'Pone (o quita) la transición de entrada de un clip de video/imagen que va pegado al anterior en la misma pista. ' +
      'Tipos: crossfade (fundido encadenado), black / white (fundido a negro / blanco), slide (el nuevo entra deslizando), push (empuja al anterior), zoom, blur (desenfoque), wipe (barrido). ' +
      'Úsalas con moderación: en cortes rítmicos o de diálogo casi siempre va mejor el corte seco.',
    inputSchema: {
      clip_id: z.string(),
      kind: z.enum(['crossfade', 'black', 'white', 'slide', 'push', 'zoom', 'blur', 'wipe', 'none']),
      duration: z.number().optional().describe('segundos (0.2–1.5; por defecto 0.4)'),
    },
  },
  async (a) => {
    const p = await getProject();
    await ops([{ op: 'setTransition', id: a.clip_id, transition: a.kind === 'none' ? null : { kind: a.kind, dur: fr(a.duration ?? 0.4, p.fps) } }]);
    return done(a.kind === 'none' ? 'Transición quitada.' : `Transición ${a.kind} puesta.`);
  },
);

server.registerTool(
  'add_marker',
  { description: 'Deja un marcador con una nota en el timeline (para señalar algo al usuario).', inputSchema: { time: z.number(), label: z.string() } },
  async ({ time, label }) => {
    const p = await getProject();
    await ops([{ op: 'addMarker', f: fr(time, p.fps), label }]);
    return text('Marcador agregado.');
  },
);

await server.connect(new StdioServerTransport());
