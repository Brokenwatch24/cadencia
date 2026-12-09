// Seguimiento: pasar un punto del video (0..1 del cuadro de origen) al lienzo, y máscaras que siguen
// a una cara o persona. Lo usan el servidor (al generar keyframes) y el render (máscaras en vivo).
import { propAt } from './anim';
import type { Clip, Mask } from './types';

/** centro x, centro y, ancho (0..1 del cuadro de origen) */
export type TrackPt = [number, number, number];

/**
 * Punto del medio → px del lienzo para el clip de video `v` en su fotograma `fv`
 * (video en «cover», con la escala, el giro y la posición animados del clip).
 */
export function srcToCanvas(W: number, H: number, mw: number, mh: number, v: Clip, fv: number, pt: TrackPt) {
  const k = Math.max(W / mw, H / mh);
  const dw = mw * k;
  const dh = mh * k;
  const s = propAt(v, 'scale', fv);
  const rot = (propAt(v, 'rotation', fv) * Math.PI) / 180;
  const lx = (pt[0] - 0.5) * dw * s;
  const ly = (pt[1] - 0.5) * dh * s;
  return {
    x: W / 2 + lx * Math.cos(rot) - ly * Math.sin(rot) + propAt(v, 'x', fv),
    y: H / 2 + lx * Math.sin(rot) + ly * Math.cos(rot) + propAt(v, 'y', fv),
    size: Math.max(1, pt[2] * dw * s),
  };
}

/** Datos para que una máscara siga a la cara o la persona del propio video. */
export interface MaskFollow {
  mediaId: string;
  target: 'face' | 'person';
  scale: boolean;
  /** fotogramas por segundo del análisis */
  tfps: number;
  /** índice (fotograma del análisis) de la primera muestra, y fotogramas entre muestras */
  from: number;
  step: number;
  pts: TrackPt[];
  /** segundo del medio en el que la máscara está exactamente en x,y,w,h (el resto se desplaza igual que el objetivo) */
  t0: number;
}

/** Punto del objetivo (interpolado) en el segundo `t` del medio. */
export function trackAt(fo: MaskFollow, t: number): TrackPt {
  const k = Math.max(0, Math.min(fo.pts.length - 1, (t * fo.tfps - fo.from) / fo.step));
  const i = Math.floor(k);
  const a = fo.pts[i];
  const b = fo.pts[Math.min(fo.pts.length - 1, i + 1)];
  const u = k - i;
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}

/** Máscara del clip en su fotograma `fv`: si sigue a algo, desplazada (y escalada) con el objetivo. */
export function maskAt(m: Mask | null | undefined, c: Clip, fv: number, fps: number, W: number, H: number, media?: { width: number; height: number }): Mask | null | undefined {
  const fo = m?.follow;
  if (!m || !fo || !media || c.mediaId !== fo.mediaId || !fo.pts.length) return m;
  const t = (c.in + fv * c.speed) / fps;
  // el fotograma del clip donde estaría t0 (puede quedar fuera del clip, no importa: solo da la referencia)
  const f0 = (fo.t0 * fps - c.in) / (c.speed || 1);
  const P = srcToCanvas(W, H, media.width, media.height, c, fv, trackAt(fo, t));
  const P0 = srcToCanvas(W, H, media.width, media.height, c, f0, trackAt(fo, fo.t0));
  const r = fo.scale ? P.size / P0.size : 1;
  return {
    ...m,
    x: P.x / W + (m.x - P0.x / W) * r,
    y: P.y / H + (m.y - P0.y / H) * r,
    w: m.w * r,
    h: m.h * r,
  };
}
