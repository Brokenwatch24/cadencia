// Stickers (emoji y etiquetas) y plantillas de texto animado. Todo son clips de texto:
// se editan después en el inspector como cualquier título.
import type { TextProps } from './types';

export interface TemplateItem {
  /** fotogramas desde el inicio de la plantilla (a 30 fps; se escala al fps del proyecto) */
  at: number;
  dur: number;
  text: Partial<TextProps>;
}

export interface TextTemplate {
  id: string;
  n: string;
  desc: string;
  items: TemplateItem[];
}

const BASE: Partial<TextProps> = { preset: 'title', uppercase: false, highlight: [] };

export const TEMPLATES: TextTemplate[] = [
  {
    id: 'impacto',
    n: 'Impacto',
    desc: 'Título enorme con contorno que late',
    items: [{ at: 0, dur: 75, text: { ...BASE, content: 'ESTO CAMBIA TODO', font: 'Anton', weight: 400, size: 150, uppercase: true, strokeWidth: 5, strokeColor: '#000000', anim: 'pop', loop: 'pulse', y: 0.42, width: 0.9 } }],
  },
  {
    id: 'tercio',
    n: 'Tercio inferior',
    desc: 'Nombre y cargo con caja',
    items: [
      { at: 0, dur: 105, text: { ...BASE, content: 'Ana Martínez', preset: 'lower', size: 64, weight: 700, font: 'Inter Variable', background: '#0c0b0e', boxOpacity: 0.9, anim: 'slide', x: 0.3, y: 0.78, align: 'left', width: 0.6 } },
      { at: 6, dur: 99, text: { ...BASE, content: 'Fundadora · Estudio', size: 40, weight: 500, font: 'Inter Variable', color: '#f2766a', background: '#ffffff', boxOpacity: 1, anim: 'slide', x: 0.3, y: 0.835, align: 'left', width: 0.6, shadow: 0 } },
    ],
  },
  {
    id: 'neon',
    n: 'Neón',
    desc: 'Letras que brillan',
    items: [{ at: 0, dur: 75, text: { ...BASE, content: 'Abierto 24/7', font: 'Dancing Script Variable', weight: 700, size: 130, color: '#fff4fb', glow: '#ff3cc7', anim: 'fade', loop: 'pulse', y: 0.4, shadow: 0 } }],
  },
  {
    id: 'etiqueta',
    n: 'Etiqueta',
    desc: 'Píldora de color',
    items: [{ at: 0, dur: 60, text: { ...BASE, content: 'NUEVO', font: 'Archivo Black', weight: 400, size: 70, color: '#141217', background: '#f0a040', boxOpacity: 1, radius: 1, anim: 'bounce', loop: 'wiggle', uppercase: true, y: 0.25, shadow: 0.2 } }],
  },
  {
    id: 'maquina',
    n: 'Máquina de escribir',
    desc: 'Aparece letra a letra',
    items: [{ at: 0, dur: 90, text: { ...BASE, content: 'Había una vez…', font: 'Space Grotesk Variable', weight: 500, size: 80, anim: 'typewriter', y: 0.5, align: 'left', x: 0.5 } }],
  },
  {
    id: 'cita',
    n: 'Cita',
    desc: 'Frase en cursiva con comillas',
    items: [
      { at: 0, dur: 90, text: { ...BASE, content: '«No sé qué hacer con mi vida»', font: 'Playfair Display Variable', italic: true, weight: 600, size: 84, anim: 'fade', y: 0.45, width: 0.82 } },
      { at: 12, dur: 78, text: { ...BASE, content: '— Todos, alguna vez', font: 'Inter Variable', weight: 500, size: 40, color: '#cfc9d6', anim: 'fade', y: 0.58 } },
    ],
  },
  {
    id: 'cuenta',
    n: 'Cuenta atrás',
    desc: '3, 2, 1… ¡ya!',
    items: ['3', '2', '1', '¡YA!'].map((c, i) => ({ at: i * 18, dur: 18, text: { ...BASE, content: c, font: 'Bebas Neue', weight: 400, size: i === 3 ? 260 : 340, color: i === 3 ? '#f2766a' : '#ffffff', anim: 'pop' as const, y: 0.45, strokeWidth: 4, strokeColor: '#000000' } })),
  },
  {
    id: 'suscribete',
    n: 'Suscríbete',
    desc: 'Botón rojo que rebota',
    items: [{ at: 0, dur: 90, text: { ...BASE, content: '🔔 SUSCRÍBETE', font: 'Archivo Black', weight: 400, size: 64, color: '#ffffff', background: '#e62117', boxOpacity: 1, radius: 0.5, anim: 'bounce', loop: 'wiggle', y: 0.8, shadow: 0.35 } }],
  },
  {
    id: 'ubicacion',
    n: 'Ubicación',
    desc: 'Lugar con pin',
    items: [{ at: 0, dur: 90, text: { ...BASE, content: '📍 Ciudad de México', font: 'Outfit Variable', weight: 700, size: 58, background: '#0c0b0e', boxOpacity: 0.75, radius: 1, anim: 'slide', loop: 'float', y: 0.14 } }],
  },
  {
    id: 'antes',
    n: 'Antes / Después',
    desc: 'Dos etiquetas para comparar',
    items: [
      { at: 0, dur: 90, text: { ...BASE, content: 'ANTES', font: 'Archivo Black', weight: 400, size: 56, color: '#141217', background: '#ffffff', boxOpacity: 1, anim: 'pop', x: 0.25, y: 0.1, uppercase: true, shadow: 0 } },
      { at: 0, dur: 90, text: { ...BASE, content: 'DESPUÉS', font: 'Archivo Black', weight: 400, size: 56, color: '#141217', background: '#7fd6a4', boxOpacity: 1, anim: 'pop', x: 0.75, y: 0.1, uppercase: true, shadow: 0 } },
    ],
  },
];

export const STICKER_GROUPS: { n: string; items: string[] }[] = [
  { n: 'Reacciones', items: ['😂', '🤯', '😍', '😱', '🥹', '😎', '🤔', '🙌', '👏', '💀', '🫠', '🤝'] },
  { n: 'Señales', items: ['👉', '👇', '👆', '➡️', '⬇️', '⭕', '❌', '✅', '❗', '❓', '⚠️', '💯'] },
  { n: 'Energía', items: ['🔥', '⚡', '✨', '💥', '🚀', '⭐', '💎', '🏆', '🎯', '💡', '❤️', '💸'] },
  { n: 'Vlog', items: ['📍', '☕', '🎬', '📸', '🎧', '✈️', '🌴', '🍕', '🏠', '💻', '📱', '⏰'] },
];

export const STICKER_LOOPS: { id: NonNullable<TextProps['loop']>; n: string }[] = [
  { id: 'none', n: 'Quieto' },
  { id: 'wiggle', n: 'Balanceo' },
  { id: 'float', n: 'Flotar' },
  { id: 'pulse', n: 'Latir' },
  { id: 'spin', n: 'Girar' },
  { id: 'shake', n: 'Temblar' },
];

export const STICKER_TEXT = (emoji: string, loop: NonNullable<TextProps['loop']> = 'wiggle'): Partial<TextProps> => ({
  ...BASE,
  content: emoji,
  size: 220,
  weight: 400,
  anim: 'pop',
  loop,
  shadow: 0.25,
  y: 0.35,
  x: 0.7,
  width: 0.5,
});
