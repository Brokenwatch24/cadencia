import type { Clip, Ease, Keyframe, KfProp } from './types';

const easeFns: Record<Ease, (t: number) => number> = {
  linear: (t) => t,
  smooth: (t) => t * t * (3 - 2 * t),
  in: (t) => t * t * t,
  out: (t) => 1 - Math.pow(1 - t, 3),
  bounce: (t) => {
    // sobrepasa un poco y vuelve (estilo "rebote" de entrada)
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
};

export function ease(name: Ease, t: number) {
  return (easeFns[name] ?? easeFns.linear)(Math.min(1, Math.max(0, t)));
}

/** Valor de una lista de keyframes en el fotograma f (relativo al clip). */
export function valueAt(kfs: Keyframe[] | undefined, f: number, base: number): number {
  if (!kfs || kfs.length === 0) return base;
  const list = [...kfs].sort((a, b) => a.f - b.f);
  if (f <= list[0].f) return list[0].v;
  const last = list[list.length - 1];
  if (f >= last.f) return last.v;
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i];
    const b = list[i + 1];
    if (f >= a.f && f <= b.f) {
      const t = b.f === a.f ? 1 : (f - a.f) / (b.f - a.f);
      // la curva la define el keyframe de destino
      return a.v + (b.v - a.v) * ease(b.ease, t);
    }
  }
  return base;
}

export function baseValue(clip: Clip, prop: KfProp): number {
  switch (prop) {
    case 'volume':
      return clip.volume;
    case 'blur':
      return clip.blur;
    default:
      return clip.transform[prop];
  }
}

export function propAt(clip: Clip, prop: KfProp, f: number): number {
  return valueAt(clip.keyframes[prop], f, baseValue(clip, prop));
}

/** Divide una lista de keyframes en el fotograma `at`, conservando el valor del corte en ambos lados. */
export function splitKeyframes(kfs: Keyframe[] | undefined, at: number, base: number) {
  if (!kfs || kfs.length === 0) return { left: undefined, right: undefined };
  const v = valueAt(kfs, at, base);
  const left = kfs.filter((k) => k.f < at);
  const right = kfs.filter((k) => k.f > at).map((k) => ({ ...k, f: k.f - at }));
  left.push({ f: at, v, ease: 'linear' });
  right.unshift({ f: 0, v, ease: 'linear' });
  return { left, right };
}
