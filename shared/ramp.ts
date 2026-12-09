// Rampas de velocidad: una curva de velocidad sobre el tiempo de SALIDA del clip (0..1).
// La velocidad entre puntos se interpola con una curva suave; el clip resultante dura
// lo que tarda en recorrer el mismo trozo de la fuente.

export type RampPoints = [number, number][];

export const RAMP_PRESETS: { id: string; n: string; desc: string; points: RampPoints }[] = [
  { id: 'heroe', n: 'Héroe', desc: 'Rápido → cámara lenta → rápido', points: [[0, 2.5], [0.3, 2.5], [0.42, 0.25], [0.68, 0.25], [0.8, 2.5], [1, 2.5]] },
  { id: 'bala', n: 'Bala', desc: 'Normal con una pausa muy lenta', points: [[0, 1], [0.3, 1], [0.42, 0.15], [0.62, 0.15], [0.74, 1], [1, 1]] },
  { id: 'montaje', n: 'Montaje', desc: 'Acelera, frena y vuelve a acelerar', points: [[0, 1], [0.15, 2.5], [0.33, 2.5], [0.45, 0.4], [0.65, 0.4], [0.77, 2.5], [1, 2.5]] },
  { id: 'entrada', n: 'Entrada rápida', desc: 'Empieza volando y se calma', points: [[0, 4], [0.28, 4], [0.55, 1], [1, 1]] },
  { id: 'salida', n: 'Salida rápida', desc: 'Normal y acelera al final', points: [[0, 1], [0.45, 1], [0.72, 4], [1, 4]] },
  { id: 'lenta', n: 'Cámara lenta suave', desc: 'Frena en el centro', points: [[0, 1], [0.3, 0.35], [0.7, 0.35], [1, 1]] },
];

export const MIN_SPEED = 0.1;
export const MAX_SPEED = 10;

/** Velocidad en u ∈ [0,1] del clip de salida. */
export function speedAt(points: RampPoints, u: number) {
  const pts = [...points].sort((a, b) => a[0] - b[0]);
  if (u <= pts[0][0]) return pts[0][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, v0] = pts[i];
    const [x1, v1] = pts[i + 1];
    if (u <= x1) {
      const t = x1 === x0 ? 1 : (u - x0) / (x1 - x0);
      const s = t * t * (3 - 2 * t);
      // interpolación en escala logarítmica: 0,25× → 1× se siente igual de suave que 1× → 4×
      return Math.exp(Math.log(v0) + (Math.log(v1) - Math.log(v0)) * s);
    }
  }
  return pts[pts.length - 1][1];
}

/** Velocidad media de la curva (la duración de salida = fuente / media). */
export function meanSpeed(points: RampPoints, steps = 400) {
  let acc = 0;
  for (let i = 0; i < steps; i++) acc += speedAt(points, (i + 0.5) / steps);
  return acc / steps;
}

/**
 * Tabla tiempo de salida → tiempo de fuente (segundos) para un trozo de `srcLen` segundos.
 * Devuelve la duración de salida y la función inversa muestreada (fuente → salida) para FFmpeg.
 */
export function rampMap(points: RampPoints, srcLen: number, knots = 48) {
  const outLen = srcLen / meanSpeed(points);
  const steps = 2000;
  const src: number[] = [0];
  let acc = 0;
  for (let i = 0; i < steps; i++) {
    acc += speedAt(points, (i + 0.5) / steps) * (outLen / steps);
    src.push(acc);
  }
  // normaliza el pequeño error numérico para acabar exactamente en srcLen
  const k = srcLen / acc;
  for (let i = 0; i < src.length; i++) src[i] *= k;
  // inversa: para tiempos de fuente equiespaciados, el tiempo de salida
  const inv: [number, number][] = [];
  let j = 0;
  for (let q = 0; q <= knots; q++) {
    const s = (q / knots) * srcLen;
    while (j < steps - 1 && src[j + 1] < s) j++;
    const a = src[j];
    const b = src[j + 1];
    const t = b > a ? (s - a) / (b - a) : 0;
    inv.push([s, ((j + t) / steps) * outLen]);
  }
  return { outLen, inv };
}

/** Expresión de FFmpeg (setpts) por tramos: tiempo de fuente T → tiempo de salida. */
export function setptsExpr(inv: [number, number][]) {
  let e = `${inv[inv.length - 1][1].toFixed(5)}`;
  for (let i = inv.length - 2; i >= 0; i--) {
    const [s0, o0] = inv[i];
    const [s1, o1] = inv[i + 1];
    const k = s1 > s0 ? (o1 - o0) / (s1 - s0) : 0;
    e = `if(lt(T\\,${s1.toFixed(5)})\\,${o0.toFixed(5)}+(T-${s0.toFixed(5)})*${k.toFixed(6)}\\,${e})`;
  }
  return e;
}
