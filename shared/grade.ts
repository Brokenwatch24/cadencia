// Corrección de color y croma como filtros SVG: se ven igual en la vista previa y al exportar
// (el render de Remotion usa el mismo Chrome). Las ruedas y curvas se hornean en una tabla
// por canal (feComponentTransfer) y el croma es una matriz de color (feColorMatrix).
import type { Chroma, Curve, Grade, Wheel } from './types';

export const IDENTITY: Curve = [
  [0, 0],
  [1, 1],
];

/** Interpolación cúbica monótona (Fritsch–Carlson): la curva no hace ondas raras entre puntos. */
export function curveFn(points?: Curve): (x: number) => number {
  const pts = [...(points?.length ? points : IDENTITY)].sort((a, b) => a[0] - b[0]);
  if (pts.length === 1) return () => pts[0][1];
  const n = pts.length;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / Math.max(1e-6, xs[i + 1] - xs[i]));
  const m: number[] = [d[0]];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  m.push(d[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/** Ángulo de cada canal en la rueda (grados desde arriba, sentido horario, como un conic-gradient). */
const CH_ANGLE = [0, 120, 240];

/** Desplazamiento de color que produce el disco de una rueda en cada canal (-1..1). */
export function wheelOffsets(w?: Wheel): [number, number, number] {
  if (!w) return [0, 0, 0];
  const r = Math.min(1, Math.hypot(w.x, w.y));
  // y crece hacia abajo en pantalla: el ángulo se mide desde arriba en sentido horario
  const phi = (Math.atan2(w.x, -w.y) * 180) / Math.PI;
  return CH_ANGLE.map((a) => r * Math.cos(((phi - a) * Math.PI) / 180)) as [number, number, number];
}

const isZero = (w?: Wheel) => !w || (Math.abs(w.x) < 1e-3 && Math.abs(w.y) < 1e-3 && Math.abs(w.l) < 1e-3);
const isIdentity = (c?: Curve) => !c || c.length < 2 || c.every(([x, y]) => Math.abs(x - y) < 1e-3);

export function gradeIsEmpty(g?: Grade) {
  if (!g) return true;
  return isZero(g.lift) && isZero(g.gamma) && isZero(g.gain) && isIdentity(g.curves?.m) && isIdentity(g.curves?.r) && isIdentity(g.curves?.g) && isIdentity(g.curves?.b);
}

/** Tabla de 64 valores por canal (r, g, b) con ruedas + curva maestra + curva del canal. */
export function gradeTables(g: Grade, size = 64): [number[], number[], number[]] {
  const lo = wheelOffsets(g.lift);
  const mo = wheelOffsets(g.gamma);
  const ho = wheelOffsets(g.gain);
  const master = curveFn(g.curves?.m);
  const chans = [g.curves?.r, g.curves?.g, g.curves?.b].map(curveFn);
  return [0, 1, 2].map((c) => {
    const lift = 0.18 * (g.lift?.l ?? 0) + 0.1 * lo[c];
    const gainK = 1 + 0.45 * (g.gain?.l ?? 0) + 0.25 * ho[c];
    const gammaExp = Math.pow(2, -(0.9 * (g.gamma?.l ?? 0) + 0.45 * mo[c]));
    const out: number[] = [];
    for (let i = 0; i < size; i++) {
      let v = i / (size - 1);
      v = v + lift * (1 - v);
      v = v * gainK;
      v = Math.pow(Math.min(1, Math.max(0, v)), gammaExp);
      v = chans[c](master(v));
      out.push(Math.min(1, Math.max(0, v)));
    }
    return out;
  }) as [number[], number[], number[]];
}

/**
 * Croma con una matriz de color: alfa = 1 − (dominancia del verde/azul − tolerancia) / suavizado.
 * La dominancia es G − (R + B)/2 (o B − (R + G)/2); el reflejo se reduce mezclando el canal con los otros dos.
 */
export function chromaMatrix(k: Chroma): string {
  const tol = 0.04 + k.tolerance * 0.36;
  const soft = 0.02 + k.softness * 0.3;
  const s = Math.min(1, Math.max(0, k.spill)) * 0.6;
  const a0 = (tol + soft) / soft;
  const w = 1 / soft;
  if (k.color === 'green') {
    return [
      [1, 0, 0, 0, 0],
      [s / 2, 1 - s, s / 2, 0, 0],
      [0, 0, 1, 0, 0],
      [w / 2, -w, w / 2, 0, a0],
    ]
      .map((r) => r.map((x) => +x.toFixed(4)).join(' '))
      .join('  ');
  }
  return [
    [1, 0, 0, 0, 0],
    [0, 1, 0, 0, 0],
    [s / 2, s / 2, 1 - s, 0, 0],
    [w / 2, w / 2, -w, 0, a0],
  ]
    .map((r) => r.map((x) => +x.toFixed(4)).join(' '))
    .join('  ');
}

export const DEFAULT_CHROMA: Chroma = { color: 'green', tolerance: 0.35, softness: 0.3, spill: 0.5 };

/** Looks de corrección de color listos para usar. */
export const GRADE_PRESETS: { n: string; g: Grade }[] = [
  { n: 'Teal & orange', g: { lift: { x: -0.35, y: 0.3, l: 0 }, gain: { x: 0.35, y: -0.15, l: 0.05 }, curves: { m: [[0, 0], [0.25, 0.2], [0.75, 0.8], [1, 1]] } } },
  { n: 'Cálido', g: { gamma: { x: 0.3, y: -0.2, l: 0.05 }, gain: { x: 0.2, y: -0.2, l: 0 } } },
  { n: 'Frío', g: { gamma: { x: -0.2, y: 0.35, l: 0 }, lift: { x: -0.1, y: 0.2, l: 0 } } },
  { n: 'Mate', g: { curves: { m: [[0, 0.08], [0.5, 0.5], [1, 0.95]] } } },
  { n: 'Contraste S', g: { curves: { m: [[0, 0], [0.25, 0.18], [0.75, 0.84], [1, 1]] } } },
  { n: 'Sombras verdes', g: { lift: { x: 0.26, y: 0.15, l: 0 }, gain: { x: 0.2, y: -0.25, l: 0 }, curves: { m: [[0, 0.04], [0.5, 0.5], [1, 1]] } } },
];
