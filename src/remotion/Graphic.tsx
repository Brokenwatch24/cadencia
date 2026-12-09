// Infografías animadas (contador, barras, lista, progreso, cita, tarjeta, comparación y fondo).
// Se dibujan dentro del clip de texto: usan su fuente, su tamaño (como unidad «em») y sus colores.
import React from 'react';
import { AbsoluteFill, Easing, interpolate } from 'remotion';
import { icons } from 'lucide-react';
import type { GraphicProps, TextProps } from '../../shared/types';
import { fmtNumber } from '../../shared/graphics';

const ease = Easing.out(Easing.cubic);
/** 0 → 1 entre `from` y `from + dur` fotogramas */
const prog = (f: number, from: number, dur: number) => interpolate(f, [from, from + Math.max(1, dur)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });

function Icon({ name, size, color }: { name?: string; size: number | string; color: string }) {
  const I = name ? (icons as Record<string, React.ComponentType<{ size?: number | string; color?: string; strokeWidth?: number }>>)[name] : undefined;
  if (!I) return null;
  return <I size={size} color={color} strokeWidth={2.2} />;
}

const LOCALE = typeof navigator !== 'undefined' ? navigator.language : undefined;

export const Graphic: React.FC<{ t: TextProps; g: GraphicProps; f: number; fps: number; W: number; H: number }> = ({ t, g, f, fps, W, H }) => {
  const accent = g.accent || t.highlightColor || '#f0a040';
  const fg = t.color;
  const dur = Math.round((g.speed ?? 1.2) * fps);
  const p = prog(f, 0, dur);
  const width = (t.width ?? 0.86) * W;
  const num = (v: number) => `${g.prefix ?? ''}${fmtNumber(v, g.decimals ?? 0, LOCALE)}${g.suffix ?? ''}`;
  const head = g.title ? (
    <div style={{ fontSize: '0.62em', letterSpacing: '0.12em', textTransform: 'uppercase', color: accent, fontWeight: 800, marginBottom: '0.5em', opacity: prog(f, 0, 8) }}>{g.title}</div>
  ) : null;

  switch (g.kind) {
    case 'counter': {
      const v = (g.from ?? 0) + ((g.value ?? 0) - (g.from ?? 0)) * p;
      return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.1em' }}>
          <div style={{ fontSize: '2.6em', fontWeight: 900, color: accent, fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>{num(v)}</div>
          {t.content && <div style={{ opacity: 0.9 }}>{t.content}</div>}
        </div>
      );
    }

    case 'progress': {
      const v = Math.max(0, Math.min(100, g.value ?? 0)) * p;
      const r = 42;
      const circ = 2 * Math.PI * r;
      return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.35em' }}>
          <div style={{ position: 'relative', width: '4.6em', height: '4.6em' }}>
            <svg viewBox="0 0 100 100" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }}>
              <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="9" />
              <circle cx="50" cy="50" r={r} fill="none" stroke={accent} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(circ * v) / 100} ${circ}`} />
            </svg>
            <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: '1.15em', fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>
              {g.prefix ?? ''}
              {fmtNumber(v, g.decimals ?? 0, LOCALE)}
              {g.suffix ?? '%'}
            </div>
          </div>
          {t.content && <div style={{ opacity: 0.9 }}>{t.content}</div>}
        </div>
      );
    }

    case 'bars': {
      const items = g.items ?? [];
      const max = Math.max(1e-9, ...items.map((it) => Math.abs(it.value ?? 0)));
      return (
        <div style={{ width, textAlign: 'left' }}>
          {head}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45em' }}>
            {items.map((it, i) => {
              const q = prog(f, 4 + i * 5, dur);
              return (
                <div key={i} style={{ opacity: prog(f, i * 5, 8) }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8em', marginBottom: '0.2em', gap: '0.6em' }}>
                    <span>{it.label}</span>
                    <span style={{ fontVariantNumeric: 'tabular-nums', opacity: 0.85 }}>{num((it.value ?? 0) * q)}</span>
                  </div>
                  <div style={{ height: '0.62em', borderRadius: '0.31em', background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${(Math.abs(it.value ?? 0) / max) * 100 * q}%`, background: i === 0 ? accent : `color-mix(in srgb, ${accent} ${Math.max(35, 85 - i * 15)}%, ${fg})`, borderRadius: '0.31em' }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    case 'list': {
      const items = g.items ?? [];
      const step = Math.max(6, Math.round(fps * 0.45));
      return (
        <div style={{ width, textAlign: 'left' }}>
          {head}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.42em' }}>
            {items.map((it, i) => {
              const q = prog(f, 6 + i * step, 12);
              return (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.5em', opacity: q, transform: `translateX(${(1 - q) * -0.8}em)` }}>
                  <div
                    style={{ flex: 'none', width: '1.35em', height: '1.35em', borderRadius: '50%', background: accent, color: '#141217', display: 'grid', placeItems: 'center', fontSize: '0.72em', fontWeight: 900, textShadow: 'none' }}
                  >
                    {it.icon ? <Icon name={it.icon} size="0.8em" color="#141217" /> : i + 1}
                  </div>
                  <div style={{ lineHeight: 1.12 }}>{it.label}</div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    case 'quote': {
      const words = t.content.split(/\s+/).filter(Boolean);
      const per = Math.max(1, Math.round(fps * 0.08));
      return (
        <div style={{ width, textAlign: t.align ?? 'center' }}>
          <div style={{ fontSize: '2.4em', lineHeight: 0.6, color: accent, fontWeight: 900, height: '0.5em', opacity: prog(f, 0, 8) }}>“</div>
          <div style={{ lineHeight: t.lineHeight ?? 1.12 }}>
            {words.map((w, i) => (
              <span key={i} style={{ opacity: prog(f, 4 + i * per, 8) }}>
                {w}{' '}
              </span>
            ))}
          </div>
          {g.title && <div style={{ marginTop: '0.55em', fontSize: '0.6em', color: accent, letterSpacing: '0.06em', opacity: prog(f, 6 + words.length * per, 10) }}>— {g.title}</div>}
        </div>
      );
    }

    case 'card': {
      const q = prog(f, 0, dur);
      return (
        <div
          style={{
            width: Math.min(width, 13 * t.size),
            display: 'flex',
            alignItems: 'center',
            gap: '0.6em',
            padding: '0.7em 0.8em',
            borderRadius: '0.6em',
            background: 'rgba(20,18,24,0.72)',
            border: `0.05em solid color-mix(in srgb, ${accent} 50%, transparent)`,
            textAlign: 'left',
            transform: `translateY(${(1 - q) * 0.6}em)`,
          }}
        >
          {g.icon && (
            <div style={{ flex: 'none', width: '2.2em', height: '2.2em', borderRadius: '0.5em', background: accent, display: 'grid', placeItems: 'center' }}>
              <Icon name={g.icon} size="1.3em" color="#141217" />
            </div>
          )}
          <div>
            {g.title && <div style={{ fontSize: '0.6em', letterSpacing: '0.1em', textTransform: 'uppercase', color: accent, fontWeight: 800, marginBottom: '0.15em' }}>{g.title}</div>}
            <div style={{ lineHeight: 1.12 }}>{t.content}</div>
          </div>
        </div>
      );
    }

    case 'compare': {
      const [a, b] = [g.items?.[0], g.items?.[1]];
      const side = (it: typeof a, i: number) => {
        const q = prog(f, 4 + i * 6, dur);
        return (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.25em', padding: '0.6em 0.4em', borderRadius: '0.5em', background: i ? `color-mix(in srgb, ${accent} 22%, rgba(20,18,24,0.7))` : 'rgba(20,18,24,0.6)', opacity: prog(f, i * 6, 10) }}>
            {it?.icon && <Icon name={it.icon} size="1.4em" color={i ? accent : fg} />}
            <div style={{ fontSize: '0.75em', opacity: 0.9, textAlign: 'center' }}>{it?.label}</div>
            {it?.value !== undefined && <div style={{ fontSize: '1.6em', fontWeight: 900, color: i ? accent : fg, fontVariantNumeric: 'tabular-nums' }}>{num(it.value * q)}</div>}
          </div>
        );
      };
      return (
        <div style={{ width, textAlign: 'center' }}>
          {head}
          <div style={{ display: 'flex', alignItems: 'stretch', gap: '0.5em', position: 'relative' }}>
            {side(a, 0)}
            <div style={{ alignSelf: 'center', fontSize: '0.6em', fontWeight: 900, color: accent, opacity: prog(f, 6, 8) }}>VS</div>
            {side(b, 1)}
          </div>
        </div>
      );
    }

    case 'background':
      return <Background t={t} g={g} f={f} fps={fps} W={W} H={H} />;
  }
  return null;
};

/** Fondo animado de pantalla completa. Color base: el del texto; acentos: resaltado y `color2`. */
const Background: React.FC<{ t: TextProps; g: GraphicProps; f: number; fps: number; W: number; H: number }> = ({ t, g, f, fps, W, H }) => {
  const base = t.color;
  const a = g.accent || t.highlightColor || '#f2766a';
  const b = g.color2 || '#6b3fd4';
  const s = f / fps;
  const m = Math.max(W, H);
  switch (g.pattern ?? 'blobs') {
    case 'gradient':
      return <AbsoluteFill style={{ background: `linear-gradient(${(s * 12) % 360}deg, ${base}, ${b} 55%, ${a})` }} />;
    case 'grid': {
      const cell = m / 14;
      return (
        <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 40%, color-mix(in srgb, ${b} 45%, ${base}), ${base} 70%)` }}>
          <AbsoluteFill
            style={{
              backgroundImage: `linear-gradient(color-mix(in srgb, ${a} 22%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, ${a} 22%, transparent) 1px, transparent 1px)`,
              backgroundSize: `${cell}px ${cell}px`,
              backgroundPosition: `0 ${(s * cell * 0.4) % cell}px`,
              maskImage: 'radial-gradient(circle at 50% 50%, black 30%, transparent 80%)',
            }}
          />
        </AbsoluteFill>
      );
    }
    case 'dots': {
      const cell = m / 22;
      return (
        <AbsoluteFill style={{ background: base }}>
          <AbsoluteFill
            style={{
              backgroundImage: `radial-gradient(color-mix(in srgb, ${a} 55%, transparent) ${cell * 0.09}px, transparent ${cell * 0.11}px)`,
              backgroundSize: `${cell}px ${cell}px`,
              backgroundPosition: `${(s * cell * 0.3) % cell}px ${(s * cell * 0.5) % cell}px`,
            }}
          />
          <AbsoluteFill style={{ background: `radial-gradient(circle at 70% 20%, color-mix(in srgb, ${b} 55%, transparent), transparent 60%)` }} />
        </AbsoluteFill>
      );
    }
    case 'rays':
      return (
        <AbsoluteFill style={{ background: base, overflow: 'hidden' }}>
          <div
            style={{
              position: 'absolute',
              left: W / 2 - m,
              top: H / 2 - m,
              width: m * 2,
              height: m * 2,
              background: `repeating-conic-gradient(from ${(s * 8) % 360}deg, color-mix(in srgb, ${a} 30%, transparent) 0deg 8deg, transparent 8deg 22deg)`,
            }}
          />
          <AbsoluteFill style={{ background: `radial-gradient(circle, transparent 10%, ${base} 75%)` }} />
        </AbsoluteFill>
      );
    case 'blobs':
    default: {
      const blob = (c: string, x: number, y: number, r: number, k: number) => (
        <div
          style={{
            position: 'absolute',
            left: (x + Math.sin(s * 0.35 * k + k) * 0.08) * W - r / 2,
            top: (y + Math.cos(s * 0.3 * k + k * 2) * 0.06) * H - r / 2,
            width: r,
            height: r,
            borderRadius: '50%',
            background: c,
            filter: `blur(${r * 0.22}px)`,
            opacity: 0.75,
          }}
        />
      );
      return (
        <AbsoluteFill style={{ background: base, overflow: 'hidden' }}>
          {blob(a, 0.2, 0.25, m * 0.55, 1)}
          {blob(b, 0.8, 0.7, m * 0.65, 1.3)}
          {blob(`color-mix(in srgb, ${a} 50%, ${b})`, 0.6, 0.15, m * 0.4, 0.8)}
        </AbsoluteFill>
      );
    }
  }
};
