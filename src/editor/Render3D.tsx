// Generar → 3D con Blender: modelos 3D y títulos 3D renderizados en segundo plano y colocados en el timeline.
// Claude tiene además herramientas para programar escenas enteras (render_blender_script) y renderizar un .blend.
import { useEffect, useState } from 'react';
import { Box, FolderOpen, Loader2, RefreshCw, Type, X } from 'lucide-react';
import type { Render3DJob } from '../../shared/types';
import { api, toast, useEditor } from '../state';

interface Status {
  found: boolean;
  path?: string;
  source?: string;
  version?: string;
  checking?: boolean;
}

type Intro = 'pop' | 'spin' | 'flip' | 'rise' | 'none';
type Motion = 'turntable' | 'float' | 'swing' | 'slow' | 'none';
type Lighting = 'studio' | 'soft' | 'dramatic' | 'neon';

const INTROS: [Intro, string][] = [
  ['pop', 'Crece'],
  ['spin', 'Gira'],
  ['flip', 'Voltea'],
  ['rise', 'Sube'],
  ['none', 'Sin entrada'],
];
const MOTIONS: [Motion, string][] = [
  ['turntable', 'Vuelta completa'],
  ['float', 'Flota'],
  ['swing', 'Oscila'],
  ['slow', 'Gira lento'],
  ['none', 'Quieto'],
];
const LIGHTS: [Lighting, string][] = [
  ['studio', 'Estudio'],
  ['soft', 'Suave'],
  ['dramatic', 'Dramática'],
  ['neon', 'Neón'],
];
const FINISHES = [
  ['gloss', 'Brillante'],
  ['matte', 'Mate'],
  ['metal', 'Metal'],
  ['chrome', 'Cromo'],
  ['neon', 'Neón'],
] as const;

const err = (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error');
const ACTIVE = new Set(['queued', 'starting', 'rendering', 'encoding', 'importing']);

function Chips<T extends string>({ value, options, onChange }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {options.map(([k, n]) => (
        <button key={k} className={`chip ${value === k ? 'coral' : ''}`} style={{ height: 22, fontSize: 11 }} onClick={() => onChange(k)}>
          {n}
        </button>
      ))}
    </div>
  );
}

export function Render3DSection() {
  const project = useEditor((s) => s.project)!;
  const playhead = useEditor((s) => s.playhead);
  const range = useEditor((s) => s.range);
  const jobs = useEditor((s) => s.renders3d);
  const [status, setStatus] = useState<Status | null>(null);
  const [pathInput, setPathInput] = useState('');
  const [kind, setKind] = useState<'model' | 'title'>('model');
  const [model, setModel] = useState('');
  const [text, setText] = useState('');
  const [color, setColor] = useState('#ffffff');
  const [finish, setFinish] = useState<(typeof FINISHES)[number][0]>('gloss');
  const [intro, setIntro] = useState<Intro>('pop');
  const [motion, setMotion] = useState<Motion>('turntable');
  const [lighting, setLighting] = useState<Lighting>('studio');
  const [seconds, setSeconds] = useState(5);
  const [transparent, setTransparent] = useState(true);
  const [realistic, setRealistic] = useState(false);
  const [busy, setBusy] = useState(false);
  const at = range ? range.start : playhead;
  const fps = project.fps;

  const load = (refresh = false) =>
    api
      .get(`/api/blender${refresh ? '?refresh=1' : ''}`)
      .then(setStatus)
      .catch(err);
  useEffect(() => {
    void load();
    api
      .get(`/api/projects/${project.id}/render3d`)
      .then((l: Render3DJob[]) => useEditor.setState({ renders3d: l }))
      .catch(() => undefined);
  }, [project.id]);
  // la versión se averigua en segundo plano (Blender tarda en arrancar la primera vez)
  useEffect(() => {
    if (!status?.checking) return;
    const t = setTimeout(() => load(), 4000);
    return () => clearTimeout(t);
  }, [status]);

  async function savePath() {
    try {
      await api.put('/api/settings', { blenderPath: pathInput });
      setPathInput('');
      await load(true);
    } catch (e) {
      err(e);
    }
  }

  async function pick() {
    try {
      const r = await api.post('/api/blender/pick', {});
      if (r.path) setModel(r.path);
    } catch (e) {
      err(e);
    }
  }

  async function go() {
    setBusy(true);
    try {
      await api.post(`/api/projects/${project.id}/render3d`, {
        mode: kind,
        ...(kind === 'model' ? { path: model } : { text, color, finish, font: 'Anton' }),
        seconds,
        at,
        transparent,
        intro,
        motion,
        lighting,
        engine: realistic ? 'cycles' : 'eevee',
        floor: realistic && kind === 'model',
      });
      toast('Renderizando en Blender: aparecerá en el timeline al terminar');
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  }

  const switchKind = (k: 'model' | 'title') => {
    setKind(k);
    setIntro(k === 'title' ? 'spin' : 'pop');
    setMotion(k === 'title' ? 'float' : 'turntable');
  };

  const visible = jobs.filter((j) => ACTIVE.has(j.status) || Date.now() - j.createdAt < 30 * 60_000).slice(-5).reverse();
  const ready = kind === 'model' ? !!model : !!text.trim();

  return (
    <>
      <div className="section-label" style={{ marginTop: 18 }}>
        <Box size={12} /> 3D con Blender
      </div>
      {status === null ? (
        <div className="dim">Buscando Blender…</div>
      ) : !status.found ? (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <b style={{ fontSize: 13 }}>No encuentro Blender</b>
          <div className="dim" style={{ fontSize: 11.5, lineHeight: 1.45 }}>
            Instálalo gratis desde blender.org (o Steam) y pulsa «Buscar de nuevo», o pega la ruta de blender.exe.
          </div>
          <input className="input mono" placeholder="C:\Program Files\Blender Foundation\Blender 4.5\blender.exe" value={pathInput} onChange={(e) => setPathInput(e.target.value)} />
          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
            <button className="btn sm" onClick={() => load(true)}>
              <RefreshCw size={12} /> Buscar de nuevo
            </button>
            <button className="btn sm primary" disabled={!pathInput.trim()} onClick={savePath}>
              Guardar ruta
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px' }}>
            <span className="dot" style={{ background: 'var(--green)' }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600 }}>{status.version ? `Blender ${status.version}` : 'Blender'}</div>
              <div className="mono dim" style={{ fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={status.path} data-no-i18n>
                {status.path}
              </div>
            </div>
            {status.checking && <Loader2 size={13} className="spin dim" />}
          </div>

          <div className="seg" style={{ display: 'flex', gap: 4, margin: '10px 0 8px' }}>
            <button className={`chip ${kind === 'model' ? 'coral' : ''}`} style={{ flex: 1, justifyContent: 'center' }} onClick={() => switchKind('model')}>
              <Box size={12} /> Modelo 3D
            </button>
            <button className={`chip ${kind === 'title' ? 'coral' : ''}`} style={{ flex: 1, justifyContent: 'center' }} onClick={() => switchKind('title')}>
              <Type size={12} /> Título 3D
            </button>
          </div>

          {kind === 'model' ? (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button className="btn sm" onClick={pick}>
                <FolderOpen size={12} /> Elegir modelo
              </button>
              <span className="dim mono" style={{ fontSize: 11, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={model} data-no-i18n>
                {model ? model.split(/[\\/]/).pop() : '.glb .gltf .obj .fbx .stl .ply .usdz .blend'}
              </span>
            </div>
          ) : (
            <>
              <textarea className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Texto del título 3D…" style={{ height: 54, padding: 8, resize: 'vertical', width: '100%' }} />
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', margin: '6px 0' }}>
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ width: 28, height: 22, border: 0, background: 'none', padding: 0 }} />
                <Chips value={finish} options={FINISHES} onChange={setFinish} />
              </div>
            </>
          )}

          <div className="dim" style={{ fontSize: 11, margin: '8px 0 4px' }}>
            Entrada
          </div>
          <Chips value={intro} options={INTROS} onChange={setIntro} />
          <div className="dim" style={{ fontSize: 11, margin: '8px 0 4px' }}>
            Movimiento
          </div>
          <Chips value={motion} options={MOTIONS} onChange={setMotion} />
          <div className="dim" style={{ fontSize: 11, margin: '8px 0 4px' }}>
            Luz
          </div>
          <Chips value={lighting} options={LIGHTS} onChange={setLighting} />

          <div className="prop-row" style={{ marginTop: 8 }}>
            <label>Duración</label>
            <input type="range" min={1} max={20} step={0.5} value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} />
            <span className="val">{`${seconds} s`}</span>
            <span />
          </div>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, marginTop: 4 }}>
            <input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} /> Fondo transparente (encima del video)
          </label>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, marginTop: 4 }}>
            <input type="checkbox" checked={realistic} onChange={(e) => setRealistic(e.target.checked)} /> Realista (Cycles: más lento, con sombra en el suelo)
          </label>

          <button className="btn primary" style={{ width: '100%', marginTop: 8, justifyContent: 'center' }} disabled={busy || !ready} onClick={go}>
            {busy ? <Loader2 size={14} className="spin" /> : <Box size={14} />}
            {`Renderizar en ${fmtSec(at / fps)}`}
          </button>
          <div className="dim" style={{ fontSize: 11.5, marginTop: 6, lineHeight: 1.45 }}>
            Se renderiza en segundo plano y se coloca en una pista «3D». También puedes pedírselo a Claude: «pon este modelo girando», «haz un logo 3D con mi nombre»…
          </div>
        </>
      )}

      {visible.length > 0 && (
        <>
          <div className="section-label">Renders 3D</div>
          {visible.map((j) => (
            <div key={j.id} className="audio-row" title={j.error ?? j.label}>
              {ACTIVE.has(j.status) ? <Loader2 size={12} className="spin dim" /> : <Box size={12} className="dim" />}
              <span className="name" data-no-i18n>
                {j.label}
              </span>
              <span className="dim mono" style={{ fontSize: 10.5 }}>
                {j.status === 'rendering'
                  ? `${j.frame}/${j.frames}`
                  : j.status === 'queued'
                    ? 'en cola'
                    : j.status === 'starting'
                      ? 'abriendo Blender'
                      : j.status === 'encoding'
                        ? 'convirtiendo'
                        : j.status === 'importing'
                          ? 'importando'
                          : j.status === 'done'
                            ? 'listo'
                            : j.status === 'cancelled'
                              ? 'cancelado'
                              : 'error'}
              </span>
              {ACTIVE.has(j.status) && (
                <button className="btn sm ghost icon" style={{ height: 22 }} title="Cancelar" onClick={() => api.post(`/api/projects/${project.id}/render3d/${j.id}/cancel`, {}).catch(err)}>
                  <X size={11} />
                </button>
              )}
            </div>
          ))}
        </>
      )}
    </>
  );
}

const fmtSec = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
