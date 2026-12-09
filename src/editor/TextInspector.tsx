// Pestaña «Texto» del inspector: tipografía completa (fuentes incluidas y del PC), color, contorno, sombra, caja y posición.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, CaseUpper, ChevronDown, Italic, Monitor, Search, Sparkles } from 'lucide-react';
import type { Clip, TextAnim, TextProps } from '../../shared/types';
import { DEFAULT_FONT, FONTS, fontDef, fontStack } from '../remotion/fonts';
import { api, apply, get, set } from '../state';
import { PropSlider } from './Inspector';
import { STICKER_LOOPS } from '../../shared/templates';
import { GraphicEditor } from './GraphicEditor';

const ANIMS: { v: TextAnim; l: string }[] = [
  { v: 'none', l: 'Ninguna' },
  { v: 'fade', l: 'Fundido' },
  { v: 'pop', l: 'Pop' },
  { v: 'slide', l: 'Deslizar' },
  { v: 'bounce', l: 'Rebote' },
  { v: 'typewriter', l: 'Máquina' },
];

/** Estilos rápidos: combinaciones listas de propiedades de texto. */
const QUICK: { label: string; patch: Partial<TextProps> }[] = [
  { label: 'Título', patch: { preset: 'title', font: DEFAULT_FONT, weight: 800, italic: false, uppercase: true, strokeWidth: 0, shadow: 0.45, background: null, letterSpacing: -0.02, color: '#ffffff' } },
  { label: 'Caption', patch: { preset: 'caption', font: 'Montserrat Variable', weight: 800, italic: false, uppercase: false, strokeWidth: 3, strokeColor: '#000000', shadow: 0.6, background: null, letterSpacing: 0, color: '#ffffff' } },
  { label: 'Contorno', patch: { preset: 'title', font: 'Anton', weight: 400, italic: false, uppercase: true, strokeWidth: 6, strokeColor: '#000000', shadow: 0, background: null, letterSpacing: 0.01, color: '#ffffff' } },
  { label: 'Caja', patch: { preset: 'title', font: 'Inter Variable', weight: 700, italic: false, uppercase: false, strokeWidth: 0, shadow: 0, background: '#ffffff', boxOpacity: 1, letterSpacing: -0.01, color: '#111111' } },
  { label: 'Rótulo', patch: { preset: 'lower', font: 'Inter Variable', weight: 600, italic: false, uppercase: false, strokeWidth: 0, shadow: 0, background: '#0c0b0e', boxOpacity: 0.82, size: 54, y: 0.82, color: '#ffffff' } },
  { label: 'Elegante', patch: { preset: 'title', font: 'Playfair Display Variable', weight: 500, italic: true, uppercase: false, strokeWidth: 0, shadow: 0.4, background: null, letterSpacing: 0, color: '#ffffff' } },
  { label: 'Cómic', patch: { preset: 'title', font: 'Bangers', weight: 400, italic: false, uppercase: true, strokeWidth: 5, strokeColor: '#111111', shadow: 0.3, background: null, letterSpacing: 0.03, color: '#ffd23f' } },
  { label: 'A mano', patch: { preset: 'title', font: 'Caveat Variable', weight: 700, italic: false, uppercase: false, strokeWidth: 0, shadow: 0.5, background: null, letterSpacing: 0, color: '#ffffff' } },
];

export function TextTab({ c }: { c: Clip }) {
  const t = c.text!;
  const upd = (patch: Partial<TextProps>) => apply({ op: 'updateClips', ids: [c.id], patch: { text: patch } });
  const live = (patch: Partial<TextProps>) => set((s) => ({ preview: { ...s.preview, [c.id]: { text: { ...s.preview?.[c.id]?.text, ...patch } } } }));
  const def = fontDef(t.font);
  const [wMin, wMax] = def?.weights ?? [100, 900];
  const align = t.align ?? 'center';

  return (
    <>
      <div className="section-label">Contenido</div>
      <textarea
        className="input"
        key={c.id + t.content}
        defaultValue={t.content}
        style={{ height: 64, padding: 8, resize: 'vertical' }}
        onBlur={(e) => e.target.value !== t.content && upd({ content: e.target.value })}
      />
      {t.graphic && <GraphicEditor c={c} />}

      <div className="section-label">Estilos rápidos</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
        {QUICK.map((q) => (
          <button key={q.label} className="chip" style={{ fontFamily: fontStack(q.patch.font), fontWeight: q.patch.weight, fontStyle: q.patch.italic ? 'italic' : undefined }} onClick={() => upd(q.patch)}>
            {q.label}
          </button>
        ))}
      </div>

      <div className="section-label">Fuente</div>
      <FontPicker c={c} value={t.font || DEFAULT_FONT} onPick={(font) => {
        const d = fontDef(font);
        // ajustar el peso al rango de la nueva fuente
        const weight = d ? Math.min(d.weights[1], Math.max(d.weights[0], t.weight)) : t.weight;
        upd({ font, weight, italic: d && !d.italic ? false : t.italic });
      }} />

      <div style={{ display: 'flex', gap: 6, margin: '8px 0' }}>
        <div className="seg">
          {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as const).map(([a, Icon]) => (
            <button key={a} className={align === a ? 'on' : ''} onClick={() => upd({ align: a })} title={`Alinear ${a === 'left' ? 'a la izquierda' : a === 'right' ? 'a la derecha' : 'al centro'}`}>
              <Icon size={13} />
            </button>
          ))}
        </div>
        <div className="seg">
          <button className={t.italic ? 'on' : ''} disabled={def && !def.italic} onClick={() => upd({ italic: !t.italic })} title={def && !def.italic ? 'Esta fuente no tiene cursiva' : 'Cursiva'}>
            <Italic size={13} />
          </button>
          <button className={t.uppercase ? 'on' : ''} onClick={() => upd({ uppercase: !t.uppercase })} title="Mayúsculas">
            <CaseUpper size={14} />
          </button>
        </div>
      </div>

      {wMin !== wMax ? (
        <PropSlider c={c} label="Peso" path="text.weight" min={wMin} max={wMax} step={def ? 10 : 100} def={400} fmt={(v) => String(Math.round(v))} />
      ) : (
        <div className="prop-row">
          <label>Peso</label>
          <span className="dim" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>Único</span>
          <span />
          <span />
        </div>
      )}
      <PropSlider c={c} label="Tamaño" path="text.size" min={16} max={320} step={1} fmt={(v) => `${Math.round(v)} px`} />
      <PropSlider c={c} label="Interletrado" path="text.letterSpacing" min={-0.1} max={0.5} step={0.005} def={-0.02} fmt={(v) => v.toFixed(2)} />
      <PropSlider c={c} label="Interlineado" path="text.lineHeight" min={0.7} max={2} step={0.01} def={1.02} fmt={(v) => v.toFixed(2)} />
      <PropSlider c={c} label="Ancho caja" path="text.width" min={0.15} max={1} step={0.01} def={0.86} fmt={(v) => `${Math.round(v * 100)} %`} />

      <div className="section-label">Color</div>
      <ColorRow label="Texto" value={t.color} onLive={(v) => live({ color: v })} onCommit={(v) => upd({ color: v })} />
      <ColorRow label="Resaltado" value={t.highlightColor ?? '#f0a040'} onLive={(v) => live({ highlightColor: v })} onCommit={(v) => upd({ highlightColor: v })} />
      <div className="prop-row">
        <label>
          <Sparkles size={11} /> Palabras
        </label>
        <input
          className="input"
          key={c.id + (t.highlight ?? []).join()}
          defaultValue={(t.highlight ?? []).join(', ')}
          placeholder="a resaltar, ej.: genio"
          style={{ height: 26, gridColumn: 'span 3' }}
          onBlur={(e) => upd({ highlight: e.target.value.split(/[,\s]+/).filter(Boolean) })}
        />
      </div>

      <div className="section-label">Contorno y sombra</div>
      <ColorRow label="Contorno" value={t.strokeColor ?? '#000000'} onLive={(v) => live({ strokeColor: v })} onCommit={(v) => upd({ strokeColor: v })} />
      <PropSlider c={c} label="Grosor" path="text.strokeWidth" min={0} max={20} step={0.5} def={0} fmt={(v) => (v ? `${v} px` : 'no')} />
      <PropSlider c={c} label="Sombra" path="text.shadow" min={0} max={1} step={0.01} def={t.preset === 'caption' ? 0.55 : 0.45} fmt={(v) => `${Math.round(v * 100)} %`} />

      <div className="section-label">Caja de fondo</div>
      <div className="prop-row">
        <label>Caja</label>
        <input
          type="checkbox"
          checked={!!t.background || t.preset === 'lower'}
          onChange={(e) => upd(e.target.checked ? { background: t.background ?? '#0c0b0e', boxOpacity: t.boxOpacity ?? 0.82 } : { background: null, preset: t.preset === 'lower' ? 'title' : t.preset })}
          style={{ justifySelf: 'start' }}
        />
        <span />
        <span />
      </div>
      {(!!t.background || t.preset === 'lower') && (
        <>
          <ColorRow label="Color caja" value={t.background ?? '#0c0b0e'} onLive={(v) => live({ background: v })} onCommit={(v) => upd({ background: v })} />
          <PropSlider c={c} label="Opacidad" path="text.boxOpacity" min={0} max={1} step={0.01} def={0.82} fmt={(v) => `${Math.round(v * 100)} %`} />
        </>
      )}

      <div className="section-label">Posición</div>
      <div className="dim" style={{ fontSize: 11.5, marginBottom: 6 }}>También puedes arrastrarlo directamente en el visor.</div>
      <PropSlider c={c} label="Horizontal" path="text.x" min={0} max={1} step={0.005} def={0.5} fmt={(v) => `${Math.round(v * 100)} %`} />
      <PropSlider c={c} label="Vertical" path="text.y" min={0} max={1} step={0.005} fmt={(v) => `${Math.round(v * 100)} %`} />
      <div style={{ display: 'flex', gap: 5, margin: '2px 0 4px 90px' }}>
        {[
          ['Arriba', 0.2],
          ['Centro', 0.5],
          ['Abajo', 0.75],
        ].map(([l, y]) => (
          <button key={l} className="chip" style={{ height: 22, fontSize: 11 }} onClick={() => upd({ y: y as number, x: 0.5 })}>
            {l}
          </button>
        ))}
      </div>

      <div className="section-label">Animación de entrada</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {ANIMS.map((a) => (
          <button key={a.v} className={`chip ${t.anim === a.v ? 'coral' : ''}`} onClick={() => upd({ anim: a.v })}>
            {a.l}
          </button>
        ))}
      </div>

      <div className="section-label">Movimiento continuo</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {STICKER_LOOPS.map((a) => (
          <button key={a.id} className={`chip ${(t.loop ?? 'none') === a.id ? 'coral' : ''}`} onClick={() => upd({ loop: a.id })}>
            {a.n}
          </button>
        ))}
      </div>

      <div className="section-label" style={{ justifyContent: 'space-between' }}>
        <span>Neón</span>
        <label className="style-part-row" style={{ margin: 0 }}>
          <input type="checkbox" checked={!!t.glow} onChange={(e) => upd({ glow: e.target.checked ? '#ff3cc7' : (null as unknown as string) })} />
          Brillo
        </label>
      </div>
      {t.glow && <ColorRow label="Color brillo" value={t.glow} onLive={(v) => live({ glow: v })} onCommit={(v) => upd({ glow: v })} />}
    </>
  );
}

/** Selector de color: vista previa en vivo mientras se elige, un solo cambio en el historial al cerrar. */
export function ColorRow({ label, value, onLive, onCommit }: { label: string; value: string; onLive: (v: string) => void; onCommit: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const commit = useRef(onCommit);
  commit.current = onCommit;
  useEffect(() => {
    const el = ref.current!;
    const h = () => commit.current(el.value);
    el.addEventListener('change', h);
    return () => el.removeEventListener('change', h);
  }, []);
  return (
    <div className="prop-row">
      <label>{label}</label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input ref={ref} type="color" value={value} onChange={(e) => onLive(e.target.value)} style={{ width: 34, height: 22, border: 0, padding: 0, background: 'none', cursor: 'pointer' }} />
        <span className="mono dim" style={{ fontSize: 11 }}>{value}</span>
      </div>
      <span />
      <span />
    </div>
  );
}

// ---- selector de fuentes ----

let systemCache: Promise<string[]> | null = null;
const loadSystem = () => (systemCache ??= api.get('/api/fonts/system').catch(() => []));

function FontPicker({ c, value, onPick }: { c: Clip; value: string; onPick: (font: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [system, setSystem] = useState<string[] | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0, width: 260, maxHeight: 380 });
  const label = fontDef(value)?.label ?? value;

  const toggle = () => {
    // la lista flota sobre todo (el inspector tiene su propio scroll y la recortaría)
    const r = wrap.current!.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 12;
    const maxHeight = Math.max(240, Math.min(460, below > 260 ? below : r.top - 12));
    const top = below > 260 ? r.bottom + 4 : r.top - 4 - maxHeight;
    setPos({ left: r.left, top, width: Math.max(r.width, 260), maxHeight });
    setOpen(!open);
  };

  useEffect(() => {
    if (!open) return;
    loadSystem().then(setSystem);
    const close = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  // vista previa al pasar el ratón por encima de una fuente
  const hover = (font: string | null) =>
    set((s) => {
      const pv = { ...s.preview };
      if (font) pv[c.id] = { text: { ...pv[c.id]?.text, font } };
      else delete pv[c.id];
      return { preview: Object.keys(pv).length ? pv : null };
    });

  const match = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase());
  const groups = useMemo(() => {
    const out: { title: string; items: { family: string; label: string }[] }[] = [];
    for (const cat of ['Sans', 'Display', 'Condensada', 'Serif', 'Manuscrita'] as const) {
      const items = FONTS.filter((f) => f.category === cat && match(f.label));
      if (items.length) out.push({ title: cat, items });
    }
    const sys = (system ?? []).filter(match).map((f) => ({ family: f, label: f }));
    if (sys.length) out.push({ title: 'Instaladas en tu PC', items: sys });
    return out;
  }, [q, system]);

  const pick = (f: string) => {
    hover(null);
    setOpen(false);
    setQ('');
    // se compara con el proyecto guardado: `value` ya trae la vista previa del hover
    const saved = get().project?.clips.find((x) => x.id === c.id)?.text?.font || DEFAULT_FONT;
    if (f !== saved) onPick(f);
  };

  return (
    <div ref={wrap} style={{ position: 'relative' }}>
      <button className="input" style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left', cursor: 'pointer' }} onClick={toggle}>
        <span style={{ flex: 1, fontFamily: fontStack(value), fontSize: 16, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
        {!fontDef(value) && <Monitor size={12} className="dim" />}
        <ChevronDown size={14} className="dim" />
      </button>
      {open && (
        <div
          className="panel"
          style={{ position: 'fixed', zIndex: 60, ...pos, display: 'flex', flexDirection: 'column', boxShadow: '0 12px 40px rgba(0,0,0,.5)' }}
          onPointerLeave={() => hover(null)}
        >
          <div style={{ padding: 8, display: 'flex', alignItems: 'center', gap: 6, borderBottom: '1px solid var(--line)' }}>
            <Search size={13} className="dim" />
            <input
              className="input"
              autoFocus
              placeholder="Buscar fuente…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setOpen(false);
                if (e.key === 'Enter' && groups[0]?.items[0]) pick(groups[0].items[0].family);
              }}
              style={{ height: 26, border: 0, background: 'transparent', padding: 0 }}
            />
          </div>
          <div className="scroll" style={{ overflowY: 'auto', padding: '4px 0' }}>
            {groups.map((g) => (
              <div key={g.title}>
                <div className="section-label" style={{ margin: '8px 10px 2px' }}>
                  {g.title === 'Instaladas en tu PC' && <Monitor size={11} />} {g.title}
                </div>
                {g.items.map((f) => (
                  <div
                    key={f.family}
                    className={`font-row ${f.family === value ? 'on' : ''}`}
                    style={{ fontFamily: fontStack(f.family) }}
                    onPointerEnter={() => hover(f.family)}
                    onClick={() => pick(f.family)}
                  >
                    {f.label}
                  </div>
                ))}
              </div>
            ))}
            {system === null && <div className="dim" style={{ fontSize: 12, padding: '6px 10px' }}>Buscando fuentes instaladas…</div>}
            {!groups.length && system !== null && <div className="dim" style={{ fontSize: 12, padding: '6px 10px' }}>Ninguna fuente coincide.</div>}
          </div>
        </div>
      )}
    </div>
  );
}
