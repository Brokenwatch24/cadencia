// Datos de una infografía (contador, barras, lista…) en la pestaña «Texto» del inspector.
import { icons } from 'lucide-react';
import type { Clip, GraphicProps } from '../../shared/types';
import { apply } from '../state';
import { ColorRow } from './TextInspector';

const PATTERNS: { v: NonNullable<GraphicProps['pattern']>; l: string }[] = [
  { v: 'blobs', l: 'Manchas' },
  { v: 'gradient', l: 'Degradado' },
  { v: 'grid', l: 'Cuadrícula' },
  { v: 'dots', l: 'Puntos' },
  { v: 'rays', l: 'Rayos' },
];

/** Iconos sugeridos (cualquier nombre de lucide.dev sirve). */
const ICONS = ['Rocket', 'Zap', 'Clock', 'Star', 'Heart', 'Check', 'TrendingUp', 'Users', 'DollarSign', 'Lightbulb', 'Target', 'Trophy', 'FolderOpen', 'Camera', 'Music', 'MapPin', 'Globe', 'Shield', 'Sparkles', 'Flame'];

/** «Etiqueta: 12 #Icono» por línea */
function parseItems(s: string): GraphicProps['items'] {
  return s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = /^(.*?)(?::\s*(-?[\d.,]+))?(?:\s+#([A-Za-z0-9]+))?$/.exec(l)!;
      const v = m[2] !== undefined ? Number(m[2].replace(',', '.')) : undefined;
      return { label: m[1].trim(), ...(v !== undefined && Number.isFinite(v) ? { value: v } : {}), ...(m[3] ? { icon: m[3] } : {}) };
    });
}
const itemsText = (items: GraphicProps['items']) => (items ?? []).map((it) => `${it.label}${it.value !== undefined ? `: ${it.value}` : ''}${it.icon ? ` #${it.icon}` : ''}`).join('\n');

export function GraphicEditor({ c }: { c: Clip }) {
  const g = c.text!.graphic!;
  const upd = (patch: Partial<GraphicProps>) => apply({ op: 'updateClips', ids: [c.id], patch: { text: { graphic: patch } } });
  const num = (label: string, key: 'value' | 'from' | 'decimals' | 'speed', step = 1) => (
    <div className="prop-row" key={key}>
      <label>{label}</label>
      <input
        className="input mono"
        type="number"
        step={step}
        key={c.id + key + g[key]}
        defaultValue={g[key] ?? ''}
        style={{ height: 26 }}
        onBlur={(e) => {
          const v = e.target.value === '' ? undefined : Number(e.target.value);
          if (v !== g[key]) upd({ [key]: v ?? null } as Partial<GraphicProps>);
        }}
      />
      <span />
      <span />
    </div>
  );
  const txt = (label: string, key: 'prefix' | 'suffix' | 'title' | 'icon', list?: string) => (
    <div className="prop-row" key={key}>
      <label>{label}</label>
      <input
        className="input"
        key={c.id + key + g[key]}
        defaultValue={g[key] ?? ''}
        list={list}
        style={{ height: 26 }}
        onBlur={(e) => e.target.value !== (g[key] ?? '') && upd({ [key]: e.target.value || null } as Partial<GraphicProps>)}
      />
      <span />
      <span />
    </div>
  );
  const hasItems = g.kind === 'bars' || g.kind === 'list' || g.kind === 'compare';

  return (
    <>
      <div className="section-label">Datos de la infografía</div>
      {g.kind === 'counter' && (
        <>
          {num('Desde', 'from')}
          {num('Hasta', 'value')}
          {num('Decimales', 'decimals')}
        </>
      )}
      {g.kind === 'progress' && num('Porcentaje', 'value')}
      {(g.kind === 'bars' || g.kind === 'list' || g.kind === 'compare' || g.kind === 'card') && txt('Encabezado', 'title')}
      {g.kind === 'quote' && txt('Autor', 'title')}
      {(g.kind === 'counter' || g.kind === 'progress' || g.kind === 'bars' || g.kind === 'compare') && (
        <>
          {txt('Antes del número', 'prefix')}
          {txt('Después del número', 'suffix')}
        </>
      )}
      {g.kind === 'card' && (
        <>
          {txt('Icono', 'icon', 'cadencia-icons')}
          <datalist id="cadencia-icons">
            {ICONS.map((i) => (
              <option key={i} value={i} />
            ))}
          </datalist>
          {g.icon && !(g.icon in icons) && <div className="dim" style={{ fontSize: 11.5, color: 'var(--coral)' }}>Ese icono no existe. Busca nombres en lucide.dev</div>}
        </>
      )}
      {hasItems && (
        <>
          <div className="dim" style={{ fontSize: 11.5, margin: '6px 0 4px' }}>
            {g.kind === 'list' ? 'Un punto por línea. Añade «#Icono» para usar un icono en vez del número.' : 'Una línea por elemento: «Etiqueta: valor». Añade «#Icono» si quieres un icono.'}
          </div>
          <textarea
            className="input mono"
            key={c.id + itemsText(g.items)}
            defaultValue={itemsText(g.items)}
            style={{ height: 92, padding: 8, resize: 'vertical', fontSize: 12 }}
            onBlur={(e) => e.target.value !== itemsText(g.items) && upd({ items: parseItems(e.target.value) })}
          />
        </>
      )}
      {g.kind === 'background' && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 6 }}>
            {PATTERNS.map((p) => (
              <button key={p.v} className={`chip ${(g.pattern ?? 'blobs') === p.v ? 'coral' : ''}`} onClick={() => upd({ pattern: p.v })}>
                {p.l}
              </button>
            ))}
          </div>
          <div className="dim" style={{ fontSize: 11.5, marginBottom: 4 }}>Color base: el color del texto. Acentos: el color de resaltado y el segundo color.</div>
          <ColorRow label="Segundo color" value={g.color2 ?? '#6b3fd4'} onLive={() => undefined} onCommit={(v) => upd({ color2: v })} />
        </>
      )}
      {g.kind !== 'background' && <ColorRow label="Acento" value={g.accent ?? c.text!.highlightColor ?? '#f0a040'} onLive={() => undefined} onCommit={(v) => upd({ accent: v })} />}
      {num('Duración de la entrada (s)', 'speed', 0.1)}
    </>
  );
}
