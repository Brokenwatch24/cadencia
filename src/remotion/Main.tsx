// Dibuja el proyecto completo. Se usa en la vista previa (Player, con proxies) y en la exportación (originales).
import React, { useEffect, useState } from 'react';
import { DEFAULT_FONT, fontStack } from './fonts';
import { Video as MediaVideo } from '@remotion/media';
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, Video, continueRender, delayRender, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { propAt } from '../../shared/anim';
import { ASPECTS, type Clip, type Mask, type MediaItem, type Multicam, type Project, type Transition } from '../../shared/types';
import { chromaMatrix, gradeIsEmpty, gradeTables } from '../../shared/grade';
import { Graphic } from './Graphic';
import { maskAt } from '../../shared/track';

export interface MainProps {
  project: Project;
  /** exportación: URL base del servidor local para leer los archivos ORIGINALES */
  sourceBase?: string;
  /** exportación: escala respecto al lienzo base (1080 de ancho) */
  scale?: number;
  /** exportación: 'edit' usa el intermedio de 1080p (mucho más rápido); 'original' los archivos de cámara */
  sourceQuality?: 'edit' | 'original';
  [key: string]: unknown;
}

export const Main: React.FC<MainProps> = ({ project, sourceBase, scale = 1, sourceQuality = 'original' }) => {
  const base = ASPECTS[project.aspect];
  const render = !!sourceBase;
  const mediaById = new Map(project.media.map((m) => [m.id, m]));
  // las pistas de arriba tapan a las de abajo → se dibujan al final
  const visual = [...project.tracks].reverse().filter((t) => t.kind !== 'audio' && !t.hidden);
  const audio = project.tracks.filter((t) => t.kind === 'audio');
  // voz limpia: un .m4a aparte que sustituye al sonido del clip
  const cleanSrc = (m?: MediaItem) =>
    m?.clean?.on && m.clean.status === 'ready' ? `${sourceBase ?? ''}/api/projects/${project.id}/source/${m.id}?q=clean` : undefined;
  const src = (m?: MediaItem) => (m ? (sourceBase ? `${sourceBase}/api/projects/${project.id}/source/${m.id}${sourceQuality === 'edit' && m.kind === 'video' ? '?q=edit' : ''}` : m.proxyUrl) : undefined);

  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      <div style={{ position: 'absolute', width: base.w, height: base.h, transform: scale !== 1 ? `scale(${scale})` : undefined, transformOrigin: '0 0' }}>
      {visual.flatMap((t) => {
        const clips = project.clips.filter((c) => c.trackId === t.id).sort((a, b) => a.start - b.start);
        return clips.map((c, i) => {
          const m = mediaById.get(c.mediaId ?? '');
          if (c.kind !== 'text' && !src(m)) return null;
          // transición de entrada propia y de salida (la de entrada del clip siguiente, si va pegado)
          const prev = clips[i - 1];
          const next = clips[i + 1];
          const enter = c.kind !== 'text' && c.transitionIn && prev && Math.abs(prev.start + prev.dur - c.start) <= 1 ? c.transitionIn : undefined;
          const exitT = c.kind !== 'text' && next?.transitionIn && next.kind !== 'text' && Math.abs(c.start + c.dur - next.start) <= 1 ? next.transitionIn : undefined;
          // los fundidos a color no necesitan que el clip anterior siga debajo
          const extend = exitT && exitT.kind !== 'black' && exitT.kind !== 'white' ? exitT.dur : 0;
          return (
            <Sequence key={c.id} from={c.start} durationInFrames={c.dur + extend} premountFor={c.kind === 'video' ? 45 : 0} name={c.label}>
              {c.kind === 'text' ? (
                <TextClip clip={c} baseW={base.w} baseH={base.h} />
              ) : (
                <TransitionWrap enter={enter ?? undefined} exit={exitT ? { ...exitT, at: c.dur } : undefined} W={base.w} angle={project.multicam?.trackIds.includes(t.id) ? { mc: project.multicam, trackId: t.id, start: c.start } : undefined}>
                  <VisualClip clip={c} media={m} W={base.w} H={base.h} src={src(m)!} audioSrc={cleanSrc(m)} alpha={!!m?.alpha || (m?.bg?.mode === 'remove' && m.bg.status === 'ready')} isImage={c.kind === 'image'} muted={t.muted} render={render} enter={enter ?? undefined} exit={exitT ? { ...exitT, at: c.dur } : undefined} />
                </TransitionWrap>
              )}
            </Sequence>
          );
        });
      })}
      {audio.flatMap((t) =>
        project.clips
          .filter((c) => c.trackId === t.id)
          .map((c) => {
            const m = mediaById.get(c.mediaId ?? '');
            const s = src(m);
            if (!s) return null;
            return (
              <Sequence key={c.id} from={c.start} durationInFrames={c.dur} premountFor={30} name={c.label}>
                <Audio
                  src={cleanSrc(m) ?? s}
                  trimBefore={c.in}
                  playbackRate={c.speed}
                  muted={t.muted || c.muted}
                  volume={(f) => volumeAt(c, f)}
                />
              </Sequence>
            );
          }),
      )}
      </div>
    </AbsoluteFill>
  );
};

/** 0 → 1 con curva suave entre `from` y `from + dur`. */
function progress(f: number, from: number, dur: number) {
  return interpolate(f, [from, from + Math.max(1, dur)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
}

/** Aplica la transición de entrada (y la de salida hacia el clip siguiente) a lo que envuelve. */
/** Ángulo activo de la multicámara en el fotograma `f` del timeline. */
export function activeAngle(mc: Multicam, f: number) {
  let cur = mc.cuts[0]?.trackId ?? mc.trackIds[0];
  for (const c of mc.cuts) if (c.f <= f) cur = c.trackId;
  return cur;
}

const TransitionWrap: React.FC<{ enter?: Transition; exit?: Transition & { at: number }; W: number; angle?: { mc: Multicam; trackId: string; start: number }; children: React.ReactNode }> = ({
  enter,
  exit,
  W,
  angle,
  children,
}) => {
  const f = useCurrentFrame();
  // multicámara: los ángulos inactivos siguen montados (sin cortes al cambiar) pero no se ven
  if (angle && activeAngle(angle.mc, angle.start + f) !== angle.trackId) return <AbsoluteFill style={{ visibility: 'hidden' }}>{children}</AbsoluteFill>;
  if (!enter && !exit) return <>{children}</>;
  let opacity = 1;
  let tx = 0;
  let scale = 1;
  let blur = 0;
  let clip: string | undefined;
  let overlay: { color: string; a: number } | null = null;
  if (enter) {
    const p = progress(f, 0, enter.dur);
    switch (enter.kind) {
      case 'crossfade':
        opacity *= p;
        break;
      case 'slide':
      case 'push':
        tx += (1 - p) * W;
        break;
      case 'zoom':
        scale *= 1.25 - 0.25 * p;
        opacity *= p;
        break;
      case 'blur':
        blur += (1 - p) * 30;
        opacity *= p;
        break;
      case 'wipe':
        clip = `inset(0 ${(1 - p) * 100}% 0 0)`;
        break;
      case 'black':
      case 'white':
        overlay = { color: enter.kind === 'black' ? '#000' : '#fff', a: 1 - progress(f, 0, enter.dur / 2) };
        break;
    }
  }
  if (exit) {
    const half = exit.kind === 'black' || exit.kind === 'white';
    const q = half ? progress(f, exit.at - exit.dur / 2, exit.dur / 2) : progress(f, exit.at, exit.dur);
    switch (exit.kind) {
      case 'push':
        tx -= q * W;
        break;
      case 'zoom':
        scale *= 1 + 0.25 * q;
        break;
      case 'blur':
        blur += q * 30;
        break;
      case 'black':
      case 'white':
        overlay = { color: exit.kind === 'black' ? '#000' : '#fff', a: Math.max(overlay?.a ?? 0, q) };
        break;
    }
  }
  return (
    <AbsoluteFill
      style={{
        opacity,
        transform: tx || scale !== 1 ? `translateX(${tx}px) scale(${scale})` : undefined,
        filter: blur > 0.05 ? `blur(${blur}px)` : undefined,
        clipPath: clip,
      }}
    >
      {children}
      {overlay && overlay.a > 0.001 && <AbsoluteFill style={{ background: overlay.color, opacity: overlay.a }} />}
    </AbsoluteFill>
  );
};

function volumeAt(c: Clip, f: number) {
  let v = propAt(c, 'volume', f);
  if (c.fadeIn > 0) v *= interpolate(f, [0, c.fadeIn], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  if (c.fadeOut > 0) v *= interpolate(f, [c.dur - c.fadeOut, c.dur], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  if (c.gain) v *= Math.pow(10, c.gain / 20);
  return Math.max(0, Math.min(4, v));
}

export function colorFilter(c: Pick<Clip, "color">, blur: number) {
  const { exposure, contrast, saturation, temperature } = c.color;
  const parts: string[] = [];
  if (exposure) parts.push(`brightness(${1 + exposure / 200})`);
  if (contrast) parts.push(`contrast(${1 + contrast / 100})`);
  if (saturation) parts.push(`saturate(${1 + saturation / 100})`);
  if (temperature > 0) parts.push(`sepia(${temperature / 320})`);
  if (temperature < 0) parts.push(`hue-rotate(${temperature * 0.25}deg) saturate(${1 + temperature / 400})`);
  if (blur > 0) parts.push(`blur(${blur}px)`);
  return parts.join(' ') || undefined;
}

/** Croma: va antes que el resto para que el color no cambie lo que se recorta. */
const fx0 = (c: Clip) => (c.fx?.chroma ? `url(#ck-${c.id})` : '');

/** Ruedas y curvas horneadas en una tabla por canal. */
const GradeDef: React.FC<{ id: string; clip: Clip }> = ({ id, clip }) => {
  const [r, g, b] = gradeTables(clip.grade!);
  const v = (t: number[]) => t.map((x) => x.toFixed(4)).join(' ');
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }}>
      <filter id={id} colorInterpolationFilters="sRGB">
        <feComponentTransfer>
          <feFuncR type="table" tableValues={v(r)} />
          <feFuncG type="table" tableValues={v(g)} />
          <feFuncB type="table" tableValues={v(b)} />
        </feComponentTransfer>
      </filter>
    </svg>
  );
};

/** Efectos de imagen que van en el `filter` CSS del clip. */
function fxFilter(c: Clip) {
  const parts: string[] = [];
  if (c.fx?.mono) parts.push(`grayscale(${c.fx.mono})`);
  if (c.fx?.sharpen) parts.push(`url(#sh-${c.id})`);
  return parts.join(' ');
}

/** Máscara de rectángulo o elipse con borde suave (CSS mask, coordenadas del cuadro). */
export function maskStyle(m?: Mask | null): React.CSSProperties | undefined {
  if (!m) return undefined;
  const pct = (v: number) => `${(v * 100).toFixed(2)}%`;
  const fe = Math.max(0.001, m.feather);
  let layers: string[];
  let composite: string[];
  if (m.shape === 'ellipse') {
    const inner = Math.max(0, 1 - fe) * 100;
    const [a, b] = m.invert ? ['transparent', '#000'] : ['#000', 'transparent'];
    layers = [`radial-gradient(${pct(m.w / 2)} ${pct(m.h / 2)} at ${pct(m.x)} ${pct(m.y)}, ${a} ${inner.toFixed(1)}%, ${b} 100%)`];
    composite = ['add'];
  } else {
    // dos degradados (horizontal y vertical) que se intersecan; el borde suave crece hacia dentro
    const band = (c: number, size: number, dir: string) => {
      const f = (fe * size) / 2;
      const s0 = c - size / 2;
      const s1 = c + size / 2;
      return `linear-gradient(${dir}, transparent ${pct(s0)}, #000 ${pct(s0 + f)}, #000 ${pct(s1 - f)}, transparent ${pct(s1)})`;
    };
    layers = [band(m.x, m.w, 'to right'), band(m.y, m.h, 'to bottom')];
    composite = ['intersect', 'add'];
    if (m.invert) {
      layers = ['linear-gradient(#000, #000)', ...layers];
      composite = ['exclude', ...composite];
    }
  }
  const image = layers.join(', ');
  return { maskImage: image, WebkitMaskImage: image, maskComposite: composite.join(', '), maskRepeat: 'no-repeat', WebkitMaskRepeat: 'no-repeat' } as React.CSSProperties;
}

const SharpenDef: React.FC<{ id: string; amount: number }> = ({ id, amount }) => {
  const a = amount * 1.2;
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }}>
      <filter id={id} colorInterpolationFilters="sRGB">
        <feConvolveMatrix order="3" preserveAlpha="true" kernelMatrix={`0 ${-a} 0 ${-a} ${1 + 4 * a} ${-a} 0 ${-a} 0`} />
      </filter>
    </svg>
  );
};

/** Grano de película: ruido que cambia en cada fotograma. */
const Grain: React.FC<{ amount: number; seed: number }> = ({ amount, seed }) => {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' seed='${seed % 97}' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`;
  return (
    <AbsoluteFill
      style={{
        backgroundImage: `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`,
        backgroundSize: '300px 300px',
        mixBlendMode: 'overlay',
        opacity: amount * 0.55,
        pointerEvents: 'none',
      }}
    />
  );
};

const VisualClip: React.FC<{ clip: Clip; media?: MediaItem; W: number; H: number; src: string; audioSrc?: string; alpha?: boolean; isImage: boolean; muted: boolean; render: boolean; enter?: Transition; exit?: Transition & { at: number } }> = ({
  clip: c,
  media,
  W,
  H,
  src,
  audioSrc,
  alpha,
  isImage,
  muted,
  render,
  enter,
  exit,
}) => {
  // el audio se cruza durante la transición
  const vol = (vf: number) => volumeAt(c, vf) * (enter ? progress(vf, 0, enter.dur) : 1) * (exit ? 1 - progress(vf, exit.at, exit.dur) : 1);
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const scale = propAt(c, 'scale', f);
  const x = propAt(c, 'x', f);
  const y = propAt(c, 'y', f);
  const rot = propAt(c, 'rotation', f);
  let opacity = propAt(c, 'opacity', f);
  // en video el fundido es de imagen y sonido
  if (c.fadeIn > 0) opacity *= interpolate(f, [0, c.fadeIn], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  if (c.fadeOut > 0) opacity *= interpolate(f, [c.dur - c.fadeOut, c.dur], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const blur = propAt(c, 'blur', f);
  const style: React.CSSProperties = {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    transform: `translate(${x}px, ${y}px) scale(${scale}) rotate(${rot}deg)`,
    opacity,
    filter: [fx0(c), colorFilter(c, blur), gradeIsEmpty(c.grade) ? '' : `url(#gr-${c.id})`, fxFilter(c)].filter(Boolean).join(' ') || undefined,
  };
  const fx = c.fx;
  return (
    <AbsoluteFill style={maskStyle(fx?.mask?.follow ? maskAt(fx.mask, c, f, fps, W, H, media) : fx?.mask)}>
      {!!fx?.sharpen && <SharpenDef id={`sh-${c.id}`} amount={fx.sharpen} />}
      {!!fx?.chroma && (
        <svg width="0" height="0" style={{ position: 'absolute' }}>
          <filter id={`ck-${c.id}`} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={chromaMatrix(fx.chroma)} />
          </filter>
        </svg>
      )}
      {!gradeIsEmpty(c.grade) && <GradeDef id={`gr-${c.id}`} clip={c} />}
      {isImage ? (
        <Img src={src} style={style} />
      ) : render && alpha ? (
        // fondo quitado: WebM con transparencia, que solo conserva el extractor de fotogramas de Remotion
        <OffthreadVideo
          src={src}
          trimBefore={c.in}
          playbackRate={c.speed}
          muted={muted || c.muted || !!audioSrc}
          volume={vol}
          transparent
          toneMapped={false}
          style={style}
        />
      ) : render ? (
        <MediaVideo
          src={src}
          trimBefore={c.in}
          playbackRate={c.speed}
          muted={muted || c.muted || !!audioSrc}
          volume={vol}
          objectFit="cover"
          style={{ ...style, objectFit: undefined }}
          fallbackOffthreadVideoProps={{ toneMapped: false }}
        />
      ) : (
        <Video
          src={src}
          trimBefore={c.in}
          playbackRate={c.speed}
          muted={muted || c.muted || !!audioSrc}
          volume={vol}
          style={style}
          pauseWhenBuffering
        />
      )}
      {audioSrc && !isImage && <Audio src={audioSrc} trimBefore={c.in} playbackRate={c.speed} muted={muted || c.muted} volume={vol} />}
      {!!fx?.vignette && (
        <AbsoluteFill style={{ background: `radial-gradient(ellipse at center, transparent ${Math.round(62 - fx.vignette * 30)}%, rgba(0,0,0,${0.35 + fx.vignette * 0.6}) 100%)`, opacity }} />
      )}
      {!!fx?.grain && <Grain amount={fx.grain} seed={f} />}
    </AbsoluteFill>
  );
};

const TextClip: React.FC<{ clip: Clip; baseW: number; baseH: number }> = ({ clip: c, baseW: W, baseH: H }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = c.text!;
  const family = t.font || DEFAULT_FONT;
  // al exportar, esperar a que la fuente esté cargada antes de capturar el fotograma
  const [fontHandle] = useState(() => delayRender(`Cargando la fuente ${family}`, { timeoutInMilliseconds: 20000 }));
  useEffect(() => {
    document.fonts
      .load(`${t.italic ? 'italic ' : ''}${t.weight} 100px "${family}"`, t.content || 'A')
      .catch(() => undefined)
      .finally(() => continueRender(fontHandle));
  }, [family, t.weight, t.italic, t.content, fontHandle]);

  // fondo animado: ocupa todo el lienzo, sin animación de entrada ni salida
  if (t.graphic?.kind === 'background') {
    return (
      <AbsoluteFill style={{ opacity: propAt(c, 'opacity', f) }}>
        <Graphic t={t} g={t.graphic} f={f} fps={fps} W={W} H={H} />
      </AbsoluteFill>
    );
  }

  const enter = spring({ frame: f, fps, config: t.anim === 'bounce' ? { damping: 8, stiffness: 140 } : { damping: 14, stiffness: 160 } });
  const exit = interpolate(f, [c.dur - 6, c.dur], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  let anim = '';
  let opacity = exit * propAt(c, 'opacity', f);
  switch (t.anim) {
    case 'fade':
      opacity *= interpolate(f, [0, 8], [0, 1], { extrapolateRight: 'clamp' });
      break;
    case 'pop':
      anim = `scale(${interpolate(enter, [0, 1], [0.6, 1])})`;
      opacity *= interpolate(f, [0, 4], [0, 1], { extrapolateRight: 'clamp' });
      break;
    case 'slide':
      anim = `translateY(${interpolate(enter, [0, 1], [60, 0])}px)`;
      opacity *= interpolate(f, [0, 6], [0, 1], { extrapolateRight: 'clamp' });
      break;
    case 'bounce':
      anim = `scale(${enter})`;
      break;
  }
  // movimiento continuo (stickers)
  const sec = f / fps;
  switch (t.loop) {
    case 'wiggle':
      anim += ` rotate(${Math.sin(sec * Math.PI * 2 * 1.1) * 8}deg)`;
      break;
    case 'float':
      anim += ` translateY(${Math.sin(sec * Math.PI * 2 * 0.6) * 0.08 * t.size}px)`;
      break;
    case 'pulse':
      anim += ` scale(${1 + Math.sin(sec * Math.PI * 2 * 1.4) * 0.06})`;
      break;
    case 'spin':
      anim += ` rotate(${(sec * 120) % 360}deg)`;
      break;
    case 'shake':
      anim += ` translate(${Math.sin(f * 2.7) * 0.03 * t.size}px, ${Math.cos(f * 3.3) * 0.03 * t.size}px)`;
      break;
  }
  const move = `translate(${propAt(c, 'x', f)}px, ${propAt(c, 'y', f)}px) rotate(${propAt(c, 'rotation', f)}deg) scale(${propAt(c, 'scale', f)})`;
  const hl = new Set((t.highlight ?? []).map((w) => norm(w)));
  const words = t.content.split(/(\s+)/);
  const visibleChars = t.anim === 'typewriter' ? Math.floor(interpolate(f, [0, Math.min(c.dur - 6, 24)], [0, t.content.length], { extrapolateRight: 'clamp' })) : Infinity;
  let shown = 0;
  const isCaption = t.preset === 'caption';
  const shadow = t.shadow ?? (isCaption ? 0.55 : 0.45);
  const stroke = t.strokeWidth ?? 0;
  const boxColor = t.background ?? (t.preset === 'lower' ? '#0c0b0e' : undefined);
  const box = boxColor ? hexA(boxColor, t.boxOpacity ?? 0.82) : undefined;

  // karaoke: la palabra que se está diciendo se resalta
  const karaoke = t.karaoke?.length
    ? t.karaoke.map((k, i) => {
        const active = f >= k.s && f < Math.max(k.e, (t.karaoke![i + 1]?.s ?? k.e));
        const said = f >= k.s;
        const pop = active ? interpolate(f - k.s, [0, 3, 6], [1, 1.08, 1], { extrapolateRight: 'clamp' }) : 1;
        return (
          <React.Fragment key={i}>
            {i > 0 && ' '}
            <span
              style={{
                display: 'inline-block',
                transform: pop !== 1 ? `scale(${pop})` : undefined,
                ...(active
                  ? isCaption && !box
                    ? { background: t.highlightColor, color: '#141217', padding: '0 0.14em', borderRadius: '0.16em', WebkitTextStroke: 0 }
                    : { color: t.highlightColor }
                  : { opacity: said || !isCaption ? 1 : 0.92 }),
              }}
            >
              {k.w}
            </span>
          </React.Fragment>
        );
      })
    : null;

  const content = t.graphic ? <Graphic t={t} g={t.graphic} f={f} fps={fps} W={W} H={H} /> : karaoke ?? words.map((w, i) => {
    if (shown >= visibleChars) return null;
    const part = w.slice(0, Math.max(0, visibleChars - shown));
    shown += w.length;
    if (!hl.has(norm(w))) return <React.Fragment key={i}>{part}</React.Fragment>;
    return (
      <span key={i} style={isCaption ? { background: t.highlightColor, color: '#141217', padding: '0 0.18em', borderRadius: '0.18em', WebkitTextStroke: 0 } : { color: t.highlightColor }}>
        {part}
      </span>
    );
  });

  return (
    <AbsoluteFill>
      <div
        data-clip-id={c.id}
        style={{
          position: 'absolute',
          left: (t.x ?? 0.5) * W,
          top: t.y * H,
          width: 'max-content',
          maxWidth: (t.width ?? 0.86) * W,
          transform: `translate(-50%, -50%) ${move} ${anim}`,
          opacity,
          textAlign: t.align ?? 'center',
          fontFamily: fontStack(family),
          fontWeight: t.weight,
          fontStyle: t.italic ? 'italic' : 'normal',
          fontSize: t.size,
          lineHeight: t.lineHeight ?? 1.02,
          letterSpacing: `${t.letterSpacing ?? -0.02}em`,
          color: t.color,
          textTransform: t.uppercase ? 'uppercase' : 'none',
          textShadow:
            [
              t.glow ? `0 0 ${Math.round(t.size * 0.08)}px ${t.glow}, 0 0 ${Math.round(t.size * 0.22)}px ${t.glow}, 0 0 ${Math.round(t.size * 0.5)}px ${t.glow}` : '',
              shadow > 0 ? `0 ${Math.round(2 + shadow * 6)}px ${Math.round(8 + shadow * 30)}px rgba(0,0,0,${Math.min(0.95, shadow)})` : '',
            ]
              .filter(Boolean)
              .join(', ') || undefined,
          WebkitTextStroke: stroke > 0 ? `${stroke * 2}px ${t.strokeColor ?? '#000000'}` : undefined,
          paintOrder: 'stroke fill',
          overflowWrap: 'break-word',
        }}
      >
        {box ? (
          <span style={{ background: box, padding: '0.12em 0.45em', borderRadius: `${t.radius ?? 0.3}em`, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' }}>{content}</span>
        ) : (
          content
        )}
      </div>
    </AbsoluteFill>
  );
};

/** #rrggbb + opacidad → rgba() */
function hexA(hex: string, a: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
