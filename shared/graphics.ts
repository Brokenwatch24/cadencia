// Infografías animadas: modelos listos para insertar (interfaz y Claude usan los mismos).
// Una infografía es un clip de texto con `text.graphic`: hereda posición, tamaño, fuente, color,
// animación de entrada, keyframes y estilo como cualquier texto.
import type { GraphicKind, TextProps } from './types';

export interface GraphicPreset {
  kind: GraphicKind;
  name: string;
  desc: string;
  /** segundos en pantalla por defecto */
  dur: number;
  text: Partial<TextProps>;
}

export const GRAPHIC_PRESETS: GraphicPreset[] = [
  {
    kind: 'counter',
    name: 'Contador',
    desc: 'Un número que sube hasta su valor',
    dur: 3,
    text: { content: 'personas lo usan cada día', size: 64, y: 0.42, anim: 'pop', uppercase: false, weight: 700, graphic: { kind: 'counter', from: 0, value: 12500, suffix: '+' } },
  },
  {
    kind: 'bars',
    name: 'Barras',
    desc: 'Comparar cantidades',
    dur: 4,
    text: {
      content: '',
      size: 46,
      y: 0.45,
      anim: 'fade',
      uppercase: false,
      weight: 700,
      width: 0.84,
      graphic: { kind: 'bars', title: 'Horas a la semana', suffix: ' h', items: [{ label: 'Reuniones', value: 12 }, { label: 'Correo', value: 8 }, { label: 'Trabajo profundo', value: 5 }] },
    },
  },
  {
    kind: 'list',
    name: 'Lista',
    desc: 'Puntos que aparecen uno a uno',
    dur: 5,
    text: {
      content: '',
      size: 52,
      y: 0.45,
      anim: 'fade',
      uppercase: false,
      weight: 700,
      width: 0.84,
      align: 'left',
      graphic: { kind: 'list', title: 'Tres claves', items: [{ label: 'Empieza por lo difícil' }, { label: 'Agrupa tareas parecidas' }, { label: 'Descansa cada hora' }] },
    },
  },
  {
    kind: 'progress',
    name: 'Progreso',
    desc: 'Anillo con un porcentaje',
    dur: 3,
    text: { content: 'de los usuarios repite', size: 56, y: 0.42, anim: 'pop', uppercase: false, weight: 700, graphic: { kind: 'progress', value: 78, suffix: '%' } },
  },
  {
    kind: 'quote',
    name: 'Cita',
    desc: 'Frase destacada con autor',
    dur: 4,
    text: { content: 'La simplicidad es la máxima sofisticación', size: 70, y: 0.45, anim: 'fade', uppercase: false, weight: 700, width: 0.82, graphic: { kind: 'quote', title: 'Leonardo da Vinci' } },
  },
  {
    kind: 'card',
    name: 'Tarjeta',
    desc: 'Icono, título y una línea',
    dur: 3,
    text: { content: 'Guarda todo en un solo lugar', size: 48, y: 0.45, anim: 'pop', uppercase: false, weight: 600, width: 0.8, graphic: { kind: 'card', title: 'Paso 1', icon: 'FolderOpen' } },
  },
  {
    kind: 'compare',
    name: 'Comparación',
    desc: 'Antes / después, A contra B',
    dur: 4,
    text: {
      content: '',
      size: 48,
      y: 0.45,
      anim: 'fade',
      uppercase: false,
      weight: 700,
      width: 0.9,
      graphic: { kind: 'compare', title: 'Antes y después', items: [{ label: 'A mano', value: 3, icon: 'Clock' }, { label: 'Con Cadencia', value: 1, icon: 'Zap' }], suffix: ' h' },
    },
  },
  {
    kind: 'background',
    name: 'Fondo animado',
    desc: 'Fondo de color en movimiento para videos sin grabación',
    dur: 10,
    text: { content: '', size: 100, y: 0.5, anim: 'none', color: '#1b1430', highlightColor: '#f2766a', graphic: { kind: 'background', pattern: 'blobs', color2: '#6b3fd4' } },
  },
];

export const GRAPHIC_KINDS = GRAPHIC_PRESETS.map((p) => p.kind) as GraphicKind[];

/** Texto con el que se nombra un clip de infografía en el timeline. */
export function graphicLabel(t: TextProps) {
  if (!t.graphic) return t.content;
  const { name, what } = graphicParts(t);
  return what ? `${name} · ${what}` : name;
}

/** Nombre del tipo (traducible) y dato principal (contenido del usuario) de una infografía. */
export function graphicParts(t: TextProps) {
  const g = t.graphic!;
  const name = GRAPHIC_PRESETS.find((p) => p.kind === g.kind)?.name ?? g.kind;
  const what = g.kind === 'counter' || g.kind === 'progress' ? `${g.prefix ?? ''}${g.value ?? 0}${g.suffix ?? ''}` : g.title || t.content;
  return { name, what };
}

/** Formatea un número con separador de miles (el del idioma) y decimales fijos. */
export function fmtNumber(n: number, decimals = 0, locale?: string) {
  return n.toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
