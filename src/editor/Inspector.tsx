import { useState } from 'react';
import { Diamond, Gauge, MousePointerClick, Palette, SlidersHorizontal, Sparkles, Type, Volume2, VolumeX, Bot } from 'lucide-react';
import { propAt } from '../../shared/anim';
import { fmtTime, PROP_LABEL } from '../../shared/ops';
import type { Clip, Ease, KfProp, TextAnim } from '../../shared/types';
import { apply, get, set, useEditor } from '../state';
import { useLiveProject } from './Viewer';
import { TextTab } from './TextInspector';

type Tab = 'clip' | 'color' | 'audio' | 'speed' | 'text';

const TABS: Record<Tab, { label: string; Icon: typeof Type }> = {
  text: { label: 'Texto', Icon: Type },
  clip: { label: 'Clip', Icon: SlidersHorizontal },
  color: { label: 'Color', Icon: Palette },
  audio: { label: 'Audio', Icon: Volume2 },
  speed: { label: 'Velocidad', Icon: Gauge },
};

function tabsFor(c: Clip): Tab[] {
  if (c.kind === 'text') return ['text', 'clip'];
  if (c.kind === 'audio') return ['audio', 'speed'];
  if (c.kind === 'image') return ['clip', 'color'];
  return ['clip', 'color', 'audio', 'speed'];
}

export function Inspector() {
  const project = useLiveProject();
  const selection = useEditor((s) => s.selection);
  const [tab, setTab] = useState<Tab>('clip');
  const clip = selection.length === 1 ? project.clips.find((c) => c.id === selection[0]) : undefined;

  if (!clip) {
    return (
      <aside className="area-insp panel">
        <div className="panel-head">
          <span className="panel-title">Inspector</span>
        </div>
        <div className="empty" style={{ marginTop: 30 }}>
          <MousePointerClick size={22} style={{ marginBottom: 8 }} />
          <div>{selection.length > 1 ? `${selection.length} clips seleccionados` : 'Selecciona un clip para ver sus propiedades'}</div>
          <div style={{ marginTop: 10, fontSize: 11.5 }}>
            <span className="kbd">S</span> cortar · <span className="kbd">Supr</span> borrar · <span className="kbd">Shift+Supr</span> borrar y cerrar
          </div>
        </div>
      </aside>
    );
  }

  const tabs = tabsFor(clip);
  const active = tabs.includes(tab) ? tab : tabs[0];
  const media = project.media.find((m) => m.id === clip.mediaId);

  return (
    <aside className="area-insp panel">
      <div className="panel-head" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className="panel-title" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {clip.kind === 'text' ? clip.text?.content : media?.name ?? clip.label}
          </span>
          {clip.author === 'claude' && (
            <span className="chip violet" title={clip.pendingRun ? 'Cambio de Claude sin aceptar' : 'Hecho por Claude'}>
              <Bot size={11} /> Claude
            </span>
          )}
        </div>
        <span className="mono dim" style={{ fontSize: 11 }}>
          {clip.trackId} · {fmtTime(clip.start, project.fps, true)} → {fmtTime(clip.start + clip.dur, project.fps, true)} · {(clip.dur / project.fps).toFixed(2)} s
        </span>
      </div>
      <div className="tabs">
        {tabs.map((t) => {
          const { label, Icon } = TABS[t];
          return (
            <button key={t} className={active === t ? 'on' : ''} onClick={() => setTab(t)}>
              <Icon size={12} style={{ verticalAlign: -1, marginRight: 4 }} />
              {label}
            </button>
          );
        })}
      </div>
      <div className="panel-body scroll" style={{ paddingTop: 8 }}>
        {active === 'clip' && <ClipTab c={clip} fps={project.fps} />}
        {active === 'color' && <ColorTab c={clip} />}
        {active === 'audio' && <AudioTab c={clip} fps={project.fps} />}
        {active === 'speed' && <SpeedTab c={clip} />}
        {active === 'text' && <TextTab c={clip} />}
      </div>
    </aside>
  );
}

// ---------- control deslizante con keyframes ----------

function pathPatch(path: string, v: unknown) {
  const keys = path.split('.');
  const out: any = {};
  let cur = out;
  keys.forEach((k, i) => (i === keys.length - 1 ? (cur[k] = v) : (cur = cur[k] = {})));
  return out;
}

function readPath(c: Clip, path: string): number | undefined {
  return path.split('.').reduce((o: any, k) => o?.[k], c) as number | undefined;
}

interface SliderProps {
  c: Clip;
  label: string;
  path: string;
  kf?: KfProp;
  min: number;
  max: number;
  step: number;
  fmt?: (v: number) => string;
  /** valor si la propiedad aún no existe en el clip */
  def?: number;
}

export function PropSlider({ c, label, path, kf, min, max, step, def = 0, fmt = (v) => String(Math.round(v * 100) / 100) }: SliderProps) {
  const playhead = useEditor((s) => s.playhead);
  const rel = Math.round(playhead - c.start);
  const inside = rel >= 0 && rel < c.dur;
  const kfs = kf ? c.keyframes[kf] : undefined;
  const animated = !!kfs?.length;
  const atKf = kfs?.find((k) => k.f === rel);
  const value = kf ? propAt(c, kf, Math.max(0, Math.min(c.dur - 1, rel))) : readPath(c, path) ?? def;

  const live = (v: number) => {
    if (animated && kf) {
      const list = (kfs ?? []).filter((k) => k.f !== rel).concat({ f: rel, v, ease: atKf?.ease ?? 'smooth' }).sort((a, b) => a.f - b.f);
      set((s) => ({ preview: { ...s.preview, [c.id]: { keyframes: { ...c.keyframes, [kf]: list } } } }));
    } else set((s) => ({ preview: { ...s.preview, [c.id]: pathPatch(path, v) } }));
  };
  const commit = () => {
    const pv = get().preview?.[c.id];
    if (!pv) return;
    if (animated && kf) {
      const v = pv.keyframes[kf].find((k: any) => k.f === rel)?.v;
      if (v !== undefined && inside) apply({ op: 'setKeyframe', id: c.id, prop: kf, f: rel, v, ease: atKf?.ease });
      else set({ preview: null });
    } else apply({ op: 'updateClips', ids: [c.id], patch: pv });
  };

  return (
    <>
      <div className="prop-row">
        <label style={animated ? { color: 'var(--amber)' } : undefined}>{label}</label>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => live(Number(e.target.value))}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
        />
        <span className="val">{fmt(value)}</span>
        {kf ? (
          <button
            className={`kf-btn ${atKf ? 'has' : ''}`}
            title={!inside ? 'Pon el cabezal sobre el clip para animar' : atKf ? 'Quitar keyframe' : `Agregar keyframe de ${PROP_LABEL[kf]} en el cabezal`}
            disabled={!inside}
            onClick={() =>
              atKf ? apply({ op: 'removeKeyframe', id: c.id, prop: kf, f: rel }) : apply({ op: 'setKeyframe', id: c.id, prop: kf, f: rel, v: value })
            }
          >
            <Diamond size={12} fill={atKf ? 'currentColor' : 'none'} />
          </button>
        ) : (
          <span />
        )}
      </div>
      {atKf && kf && (
        <div style={{ display: 'flex', gap: 4, margin: '0 0 6px 90px' }}>
          {(['linear', 'smooth', 'in', 'out', 'bounce'] as Ease[]).map((e) => (
            <button
              key={e}
              className={`chip ${atKf.ease === e ? 'coral' : ''}`}
              style={{ height: 20, fontSize: 10.5, padding: '0 6px' }}
              onClick={() => apply({ op: 'setKeyframe', id: c.id, prop: kf, f: rel, v: atKf.v, ease: e })}
            >
              {EASE_LABEL[e]}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

const EASE_LABEL: Record<Ease, string> = { linear: 'Lineal', smooth: 'Suave', in: 'Entrada', out: 'Salida', bounce: 'Rebote' };

// ---------- pestañas ----------

function ClipTab({ c, fps }: { c: Clip; fps: number }) {
  const kfCount = Object.values(c.keyframes).reduce((n, l) => n + (l?.length ?? 0), 0);
  return (
    <>
      <div className="section-label">
        Transformar {kfCount > 0 && <span style={{ color: 'var(--amber)' }}>· {kfCount} keyframes</span>}
        <button className="btn ghost sm" style={{ marginLeft: 'auto', height: 20 }} onClick={() => apply({ op: 'updateClips', ids: [c.id], patch: { transform: { scale: 1, x: 0, y: 0, rotation: 0, opacity: 1 }, keyframes: {} } })}>
          Restablecer
        </button>
      </div>
      <PropSlider c={c} label="Escala" path="transform.scale" kf="scale" min={0.1} max={3} step={0.01} fmt={(v) => `${Math.round(v * 100)} %`} />
      <PropSlider c={c} label="Posición X" path="transform.x" kf="x" min={-1200} max={1200} step={1} fmt={(v) => `${Math.round(v)}`} />
      <PropSlider c={c} label="Posición Y" path="transform.y" kf="y" min={-1200} max={1200} step={1} fmt={(v) => `${Math.round(v)}`} />
      <PropSlider c={c} label="Rotación" path="transform.rotation" kf="rotation" min={-180} max={180} step={0.5} fmt={(v) => `${v.toFixed(1)}°`} />
      <PropSlider c={c} label="Opacidad" path="transform.opacity" kf="opacity" min={0} max={1} step={0.01} fmt={(v) => `${Math.round(v * 100)} %`} />
      {c.kind !== 'text' && <PropSlider c={c} label="Desenfoque" path="blur" kf="blur" min={0} max={60} step={0.5} fmt={(v) => `${v.toFixed(1)} px`} />}
      <div className="section-label">Fundidos</div>
      <PropSlider c={c} label="Entrada" path="fadeIn" min={0} max={Math.min(c.dur, fps * 3)} step={1} fmt={(v) => `${(v / fps).toFixed(1)} s`} />
      <PropSlider c={c} label="Salida" path="fadeOut" min={0} max={Math.min(c.dur, fps * 3)} step={1} fmt={(v) => `${(v / fps).toFixed(1)} s`} />
      <p className="dim" style={{ fontSize: 11.5 }}>
        <Diamond size={10} style={{ verticalAlign: -1 }} /> Pulsa el rombo para fijar un keyframe en el cabezal; después mueve el cabezal y cambia el valor.
      </p>
    </>
  );
}

function ColorTab({ c }: { c: Clip }) {
  return (
    <>
      <div className="section-label">
        Ajustes básicos
        <button className="btn ghost sm" style={{ marginLeft: 'auto', height: 20 }} onClick={() => apply({ op: 'updateClips', ids: [c.id], patch: { color: { exposure: 0, contrast: 0, saturation: 0, temperature: 0 } } })}>
          Restablecer
        </button>
      </div>
      <PropSlider c={c} label="Exposición" path="color.exposure" min={-100} max={100} step={1} />
      <PropSlider c={c} label="Contraste" path="color.contrast" min={-100} max={100} step={1} />
      <PropSlider c={c} label="Saturación" path="color.saturation" min={-100} max={100} step={1} />
      <PropSlider c={c} label="Temperatura" path="color.temperature" min={-100} max={100} step={1} />
      <div className="section-label">Looks rápidos</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {[
          { n: 'Vivo (D-Log M)', v: { exposure: 8, contrast: 28, saturation: 45, temperature: 12 } },
          { n: 'Cálido', v: { exposure: 4, contrast: 10, saturation: 10, temperature: 35 } },
          { n: 'Frío', v: { exposure: 0, contrast: 12, saturation: -5, temperature: -40 } },
          { n: 'Apagado', v: { exposure: 2, contrast: -15, saturation: -35, temperature: 8 } },
        ].map((l) => (
          <button key={l.n} className="chip" onClick={() => apply({ op: 'updateClips', ids: get().selection, patch: { color: l.v } }, `Look ${l.n}`)}>
            {l.n}
          </button>
        ))}
      </div>
      <p className="dim" style={{ fontSize: 11.5 }}>Se aplican a todos los clips seleccionados. Los LUT (.cube) llegan con los estilos.</p>
    </>
  );
}

function AudioTab({ c, fps }: { c: Clip; fps: number }) {
  return (
    <>
      <div className="section-label">Volumen</div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
        <button className={`chip ${c.muted ? 'coral' : ''}`} onClick={() => apply({ op: 'updateClips', ids: [c.id], patch: { muted: !c.muted } })}>
          {c.muted ? <VolumeX size={12} /> : <Volume2 size={12} />} {c.muted ? 'Silenciado' : 'Con sonido'}
        </button>
      </div>
      <PropSlider c={c} label="Volumen" path="volume" kf="volume" min={0} max={2} step={0.01} fmt={(v) => `${Math.round(v * 100)} %`} />
      <PropSlider c={c} label="Ganancia" path="gain" def={0} min={-18} max={18} step={0.5} fmt={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`} />
      <PropSlider c={c} label="Fundido ent." path="fadeIn" min={0} max={Math.min(c.dur, fps * 3)} step={1} fmt={(v) => `${(v / fps).toFixed(1)} s`} />
      <PropSlider c={c} label="Fundido sal." path="fadeOut" min={0} max={Math.min(c.dur, fps * 3)} step={1} fmt={(v) => `${(v / fps).toFixed(1)} s`} />
    </>
  );
}

function SpeedTab({ c }: { c: Clip }) {
  return (
    <>
      <div className="section-label">Velocidad constante</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 4].map((s) => (
          <button key={s} className={`chip ${c.speed === s ? 'coral' : ''}`} onClick={() => apply({ op: 'setSpeed', id: c.id, speed: s })}>
            {s}×
          </button>
        ))}
      </div>
      <p className="dim" style={{ fontSize: 11.5 }}>La duración del clip cambia en proporción. Las rampas de velocidad se pueden pedir a Claude.</p>
    </>
  );
}
