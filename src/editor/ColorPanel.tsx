// Panel de color: looks de corrección, ruedas (sombras, medios tonos, luces), curvas y croma.
import { useRef, useState } from 'react';
import { Contrast, Pipette, RotateCcw, Spline } from 'lucide-react';
import { curveFn, DEFAULT_CHROMA, GRADE_PRESETS, IDENTITY, wheelOffsets } from '../../shared/grade';
import type { Clip, Grade, Wheel } from '../../shared/types';
import { apply, set, useEditor } from '../state';
import { CurveEditor } from './CurveEditor';
import { PropSlider } from './Inspector';

type WheelKey = 'lift' | 'gamma' | 'gain';
type CurveKey = 'm' | 'r' | 'g' | 'b';

const WHEELS: { k: WheelKey; n: string }[] = [
  { k: 'lift', n: 'Sombras' },
  { k: 'gamma', n: 'Tonos medios' },
  { k: 'gain', n: 'Luces' },
];

const CURVES: { k: CurveKey; n: string; color: string }[] = [
  { k: 'm', n: 'Maestra', color: '#f3f0f5' },
  { k: 'r', n: 'Rojo', color: '#ff6b6b' },
  { k: 'g', n: 'Verde', color: '#6fdc8c' },
  { k: 'b', n: 'Azul', color: '#6ea8ff' },
];

const ZERO: Wheel = { x: 0, y: 0, l: 0 };

/** Cambios en vivo (sin historial) mientras se arrastra. */
const livePatch = (id: string, grade: Grade) => set((s) => ({ preview: { ...s.preview, [id]: { grade } } }));

export function ColorPanel() {
  const project = useEditor((s) => s.project)!;
  const selection = useEditor((s) => s.selection);
  const preview = useEditor((s) => s.preview);
  const visual = project.clips.filter((c) => selection.includes(c.id) && (c.kind === 'video' || c.kind === 'image'));
  const base = visual[0];
  // el clip con los cambios que se están arrastrando
  const c: Clip | undefined = base && preview?.[base.id]?.grade ? { ...base, grade: mergeGrade(base.grade, preview[base.id].grade) } : base;
  const [curve, setCurve] = useState<CurveKey>('m');
  const ids = visual.map((x) => x.id);

  return (
    <>
      <div className="panel-head">
        <Contrast size={16} />
        <span className="panel-title">Color</span>
        {c?.grade && (
          <button className="btn sm ghost" style={{ marginLeft: 'auto', height: 24 }} onClick={() => apply({ op: 'updateClips', ids, patch: { grade: null } }, 'Quitar corrección de color')}>
            <RotateCcw size={11} /> Restablecer
          </button>
        )}
      </div>
      <div className="panel-body scroll">
        {!c ? (
          <div className="dim" style={{ fontSize: 12, lineHeight: 1.45 }}>
            Selecciona uno o varios clips de video o imagen para corregir el color: ruedas de sombras, medios tonos y luces, curvas y pantalla verde.
          </div>
        ) : (
          <>
            <div className="section-label" style={{ marginTop: 4 }}>
              Looks {visual.length > 1 ? `· ${visual.length} clips` : ''}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {GRADE_PRESETS.map((g) => (
                <button key={g.n} className="chip" onClick={() => apply([{ op: 'updateClips', ids, patch: { grade: null } }, { op: 'updateClips', ids, patch: { grade: g.g } }], `Color ${g.n}`)}>
                  {g.n}
                </button>
              ))}
            </div>

            <div className="section-label">Ruedas</div>
            <div className="wheels">
              {WHEELS.map((w) => (
                <WheelControl
                  key={w.k}
                  label={w.n}
                  value={c.grade?.[w.k] ?? ZERO}
                  onLive={(v) => livePatch(c.id, { [w.k]: v })}
                  onCommit={(v) => apply({ op: 'updateClips', ids, patch: { grade: { [w.k]: v } } }, `Rueda de ${w.n.toLowerCase()}`)}
                />
              ))}
            </div>

            <div className="section-label">
              <Spline size={12} /> Curvas
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6 }}>
              {CURVES.map((cv) => (
                <button key={cv.k} className={`chip ${curve === cv.k ? 'coral' : ''}`} style={{ height: 22, fontSize: 11, color: curve === cv.k ? undefined : cv.color }} onClick={() => setCurve(cv.k)}>
                  {cv.n}
                </button>
              ))}
            </div>
            <CurveEditor
              points={c.grade?.curves?.[curve] ?? IDENTITY}
              fn={curveFn}
              color={CURVES.find((x) => x.k === curve)!.color}
              onLive={(pts) => livePatch(c.id, { curves: { [curve]: pts } })}
              onCommit={(pts) => apply({ op: 'updateClips', ids, patch: { grade: { curves: { [curve]: pts } } } }, `Curva ${CURVES.find((x) => x.k === curve)!.n.toLowerCase()}`)}
            />
            <div className="dim" style={{ fontSize: 11, display: 'flex', justifyContent: 'space-between', marginTop: 2 }}>
              <span>Clic para agregar · doble clic para quitar</span>
              <button className="link-btn" onClick={() => apply({ op: 'updateClips', ids, patch: { grade: { curves: { [curve]: null } } } }, 'Restablecer curva')}>
                Restablecer curva
              </button>
            </div>

            <ChromaSection c={c} ids={ids} />
          </>
        )}
      </div>
    </>
  );
}

function mergeGrade(a: Grade | undefined, b: Grade): Grade {
  return { ...a, ...b, curves: { ...a?.curves, ...b.curves } };
}

/** Rueda de color: el disco empuja el tono, el deslizador la luminancia. Doble clic: al centro. */
function WheelControl({ label, value, onLive, onCommit }: { label: string; value: Wheel; onLive: (w: Wheel) => void; onCommit: (w: Wheel) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const cur = useRef(value);
  const [drag, setDrag] = useState(false);
  // radio útil de la rueda: 45 % de su ancho (se adapta al ancho del panel)
  const fromEvent = (e: React.PointerEvent): Wheel => {
    const r = el.current!.getBoundingClientRect();
    const R = r.width * 0.45;
    let x = (e.clientX - r.left - r.width / 2) / R;
    let y = (e.clientY - r.top - r.height / 2) / R;
    const d = Math.hypot(x, y);
    if (d > 1) (x /= d), (y /= d);
    // arrastre fino: la rueda corrige poco cerca del centro
    return { ...cur.current, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 };
  };
  const [r, g, b] = wheelOffsets(value);
  const tint = `rgb(${Math.round(128 + r * 127)},${Math.round(128 + g * 127)},${Math.round(128 + b * 127)})`;
  return (
    <div className="wheel-ctl">
      <div
        ref={el}
        className="wheel"
        onPointerDown={(e) => {
          el.current!.setPointerCapture(e.pointerId);
          setDrag(true);
          cur.current = fromEvent(e);
          onLive(cur.current);
        }}
        onPointerMove={(e) => {
          if (!drag) return;
          cur.current = fromEvent(e);
          onLive(cur.current);
        }}
        onPointerUp={() => {
          setDrag(false);
          onCommit(cur.current);
        }}
        onDoubleClick={() => onCommit({ ...value, x: 0, y: 0 })}
      >
        <span className="puck" style={{ left: `${50 + value.x * 45}%`, top: `${50 + value.y * 45}%`, background: tint }} />
      </div>
      <input
        type="range"
        min={-1}
        max={1}
        step={0.01}
        value={value.l}
        onChange={(e) => {
          cur.current = { ...value, l: Number(e.target.value) };
          onLive(cur.current);
        }}
        onPointerUp={() => onCommit(cur.current)}
        onKeyUp={() => onCommit(cur.current)}
        onDoubleClick={() => onCommit({ ...value, l: 0 })}
      />
      <div className="wheel-label">
        {label} <span className="dim">{value.l > 0 ? '+' : ''}{Math.round(value.l * 100)}</span>
      </div>
    </div>
  );
}

function ChromaSection({ c, ids }: { c: Clip; ids: string[] }) {
  const k = c.fx?.chroma;
  return (
    <>
      <div className="section-label" style={{ justifyContent: 'space-between' }}>
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <Pipette size={12} /> Croma
        </span>
        <label className="style-part-row" style={{ margin: 0 }}>
          <input type="checkbox" checked={!!k} onChange={(e) => apply({ op: 'updateClips', ids, patch: { fx: { chroma: e.target.checked ? DEFAULT_CHROMA : null } } }, e.target.checked ? 'Croma' : 'Quitar croma')} />
          Pantalla verde o azul
        </label>
      </div>
      {k ? (
        <>
          <div style={{ display: 'flex', gap: 5, marginBottom: 6 }}>
            {(['green', 'blue'] as const).map((col) => (
              <button key={col} className={`chip ${k.color === col ? 'coral' : ''}`} onClick={() => apply({ op: 'updateClips', ids, patch: { fx: { chroma: { color: col } } } }, 'Color del croma')}>
                <span className="swatch" style={{ background: col === 'green' ? '#1fbf4a' : '#2266ee' }} /> {col === 'green' ? 'Verde' : 'Azul'}
              </button>
            ))}
          </div>
          <PropSlider c={c} label="Tolerancia" path="fx.chroma.tolerance" min={0} max={1} step={0.01} fmt={(v) => `${Math.round(v * 100)}`} />
          <PropSlider c={c} label="Borde suave" path="fx.chroma.softness" min={0} max={1} step={0.01} fmt={(v) => `${Math.round(v * 100)}`} />
          <PropSlider c={c} label="Quitar reflejo" path="fx.chroma.spill" min={0} max={1} step={0.01} fmt={(v) => `${Math.round(v * 100)}`} />
          <div className="dim" style={{ fontSize: 11.5, lineHeight: 1.45, marginTop: 4, marginBottom: 14 }}>
            Lo recortado deja ver las pistas de abajo. Sube la tolerancia si queda verde y bájala si se come a la persona.
          </div>
        </>
      ) : (
        <div className="dim" style={{ fontSize: 12, lineHeight: 1.45, marginBottom: 14 }}>
          Para videos grabados con fondo verde o azul.
        </div>
      )}
    </>
  );
}

