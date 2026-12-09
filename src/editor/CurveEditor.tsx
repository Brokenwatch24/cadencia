// Editor de curvas: arrastra puntos, clic en vacío para agregar, doble clic en un punto para quitarlo.
// Trabaja en coordenadas normalizadas (0..1); `toY`/`fromY` convierten el valor guardado.
import { useRef, useState } from 'react';

interface Props {
  points: [number, number][];
  /** valor guardado → 0..1 vertical */
  toY?: (v: number) => number;
  fromY?: (y: number) => number;
  /** curva dibujada (en valores guardados) para x en 0..1 */
  fn: (pts: [number, number][]) => (x: number) => number;
  color?: string;
  height?: number;
  /** los extremos se pueden mover solo en vertical */
  lockEnds?: boolean;
  /** línea de referencia (valor guardado), p. ej. velocidad 1× */
  guide?: number;
  onLive: (pts: [number, number][]) => void;
  onCommit: (pts: [number, number][]) => void;
}

const ident = (v: number) => v;

export function CurveEditor({ points, toY = ident, fromY = ident, fn, color = '#f3f0f5', height = 200, lockEnds = true, guide, onLive, onCommit }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const live = useRef(points);
  live.current = points;
  const W = 260;
  const H = height;
  const pad = 8;
  const sx = (x: number) => pad + x * (W - pad * 2);
  const sy = (y: number) => H - pad - y * (H - pad * 2);
  const sorted = [...points].sort((a, b) => a[0] - b[0]);

  const local = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const x = (((e.clientX - r.left) / r.width) * W - pad) / (W - pad * 2);
    const y = (H - pad - ((e.clientY - r.top) / r.height) * H) / (H - pad * 2);
    return [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))] as const;
  };

  const f = fn(sorted);
  const path = Array.from({ length: 97 }, (_, i) => {
    const x = i / 96;
    return `${i ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(Math.min(1, Math.max(0, toY(f(x))))).toFixed(1)}`;
  }).join(' ');

  function down(e: React.PointerEvent) {
    const [x, y] = local(e);
    // ¿cerca de un punto existente?
    const hit = sorted.findIndex(([px, pv]) => Math.abs(sx(px) - sx(x)) < 9 && Math.abs(sy(toY(pv)) - sy(y)) < 9);
    svg.current?.setPointerCapture(e.pointerId);
    if (hit >= 0) {
      setDrag(hit);
      live.current = sorted;
      return;
    }
    const next = [...sorted, [x, fromY(y)] as [number, number]].sort((a, b) => a[0] - b[0]);
    live.current = next;
    setDrag(next.findIndex((p) => p[0] === x));
    onLive(next);
  }

  function move(e: React.PointerEvent) {
    if (drag === null) return;
    const [x, y] = local(e);
    const pts = [...live.current];
    const isEnd = drag === 0 || drag === pts.length - 1;
    const lo = drag > 0 ? pts[drag - 1][0] + 0.01 : 0;
    const hi = drag < pts.length - 1 ? pts[drag + 1][0] - 0.01 : 1;
    const nx = lockEnds && isEnd ? pts[drag][0] : Math.min(hi, Math.max(lo, x));
    pts[drag] = [nx, fromY(y)];
    live.current = pts;
    onLive(pts);
  }

  function up() {
    if (drag === null) return;
    setDrag(null);
    onCommit(live.current);
  }

  function dbl(e: React.MouseEvent) {
    const r = svg.current!.getBoundingClientRect();
    const x = (((e.clientX - r.left) / r.width) * W - pad) / (W - pad * 2);
    const y = (H - pad - ((e.clientY - r.top) / r.height) * H) / (H - pad * 2);
    const hit = sorted.findIndex(([px, pv]) => Math.abs(sx(px) - sx(x)) < 9 && Math.abs(sy(toY(pv)) - sy(y)) < 9);
    if (hit > 0 && hit < sorted.length - 1) onCommit(sorted.filter((_, i) => i !== hit));
  }

  return (
    <svg ref={svg} className="curve-editor" viewBox={`0 0 ${W} ${H}`} style={{ height: H }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onDoubleClick={dbl}>
      {[0.25, 0.5, 0.75].map((g) => (
        <g key={g}>
          <line x1={sx(g)} x2={sx(g)} y1={sy(0)} y2={sy(1)} className="grid" />
          <line x1={sx(0)} x2={sx(1)} y1={sy(g)} y2={sy(g)} className="grid" />
        </g>
      ))}
      <rect x={sx(0)} y={sy(1)} width={sx(1) - sx(0)} height={sy(0) - sy(1)} className="frame" />
      {guide !== undefined && <line x1={sx(0)} x2={sx(1)} y1={sy(toY(guide))} y2={sy(toY(guide))} className="guide" />}
      <path d={path} fill="none" stroke={color} strokeWidth={2} />
      {sorted.map(([x, v], i) => (
        <circle key={i} cx={sx(x)} cy={sy(toY(v))} r={drag === i ? 6 : 4.5} fill={color} stroke="#0c0b0e" strokeWidth={1.5} />
      ))}
    </svg>
  );
}
