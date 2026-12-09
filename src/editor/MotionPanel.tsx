// Panel de movimiento: rampas de velocidad, estabilización, seguimiento de cara/persona y multicámara.
import { useEffect, useState } from 'react';
import { Check, Gauge, Loader2, Move, ScanFace, Video, Vibrate, Wand2, X } from 'lucide-react';
import { clipEnd, fmtTime } from '../../shared/ops';
import { MAX_SPEED, meanSpeed, MIN_SPEED, RAMP_PRESETS, speedAt, type RampPoints } from '../../shared/ramp';
import type { Clip, MediaItem, Project } from '../../shared/types';
import { activeAngle } from '../remotion/Main';
import { api, apply, get, toast, useEditor } from '../state';
import { CurveEditor } from './CurveEditor';

const err = (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error');

export function MotionPanel() {
  const project = useEditor((s) => s.project)!;
  const selection = useEditor((s) => s.selection);
  const sel = project.clips.filter((c) => selection.includes(c.id));
  const video = sel.find((c) => c.kind === 'video');
  const follower = sel.find((c) => c.kind === 'text' || c.kind === 'image');

  return (
    <>
      <div className="panel-head">
        <Move size={16} />
        <span className="panel-title">Movimiento</span>
      </div>
      <div className="panel-body scroll">
        <RampSection project={project} c={video} />
        <StabSection project={project} c={video} />
        <FollowSection project={project} c={follower} />
        <MulticamSection project={project} sel={sel} />
      </div>
    </>
  );
}

// ---------------- Rampas ----------------

const toY = (v: number) => (Math.log10(Math.max(MIN_SPEED, Math.min(MAX_SPEED, v))) + 1) / 2;
const fromY = (y: number) => Math.round(10 ** (y * 2 - 1) * 100) / 100;
const rampFn = (pts: [number, number][]) => (x: number) => speedAt(pts, x);

function RampSection({ project, c }: { project: Project; c?: Clip }) {
  const [points, setPoints] = useState<RampPoints>(c?.ramp?.points ?? RAMP_PRESETS[0].points);
  const [preset, setPreset] = useState(c?.ramp?.preset ?? RAMP_PRESETS[0].n);
  const [busy, setBusy] = useState(false);
  const [audio, setAudio] = useState(c?.ramp?.audio ?? true);
  useEffect(() => {
    if (c?.ramp) {
      setPoints(c.ramp.points);
      setPreset(c.ramp.preset);
      setAudio(c.ramp.audio ?? false);
    }
  }, [c?.id, c?.ramp]);
  if (!c) {
    return (
      <>
        <div className="section-label" style={{ marginTop: 4 }}>
          <Gauge size={12} /> Rampa de velocidad
        </div>
        <div className="dim" style={{ fontSize: 12, lineHeight: 1.45 }}>
          Selecciona un clip de video para acelerarlo y frenarlo dentro del mismo plano (efecto «héroe», «bala»…).
        </div>
      </>
    );
  }
  const orig = c.ramp?.orig ?? { dur: c.dur, speed: c.speed };
  const outFrames = Math.round((orig.dur * orig.speed) / meanSpeed(points));

  async function run() {
    setBusy(true);
    try {
      const r = await api.post(`/api/projects/${project.id}/clips/${c!.id}/ramp`, { preset, points, audio });
      toast(`Rampa aplicada: el clip dura ahora ${fmtTime(r.dur, project.fps)}`);
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="section-label" style={{ marginTop: 4, justifyContent: 'space-between' }}>
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <Gauge size={12} /> Rampa de velocidad
        </span>
        {c.ramp && <span className="badge-ok">{c.ramp.preset}</span>}
      </div>
      <div className="ramp-presets">
        {RAMP_PRESETS.map((r) => (
          <button
            key={r.id}
            className={`ramp-card ${preset === r.n ? 'on' : ''}`}
            title={r.desc}
            onClick={() => {
              setPoints(r.points);
              setPreset(r.n);
            }}
          >
            <MiniCurve points={r.points} />
            <span>{r.n}</span>
          </button>
        ))}
      </div>
      <CurveEditor
        points={points}
        toY={toY}
        fromY={fromY}
        fn={rampFn}
        color="#f0a040"
        height={140}
        lockEnds
        guide={1}
        onLive={(p) => {
          setPoints(p);
          setPreset('Personalizada');
        }}
        onCommit={(p) => {
          setPoints(p);
          setPreset('Personalizada');
        }}
      />
      <div className="dim" style={{ fontSize: 11, display: 'flex', justifyContent: 'space-between', margin: '2px 0 8px' }}>
        <span>Arriba más rápido (hasta 10×) · la línea es 1×</span>
        <span>
          {fmtTime(c.dur, project.fps)} → {fmtTime(outFrames, project.fps)}
        </span>
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <button className="btn sm primary" disabled={busy || !project.media.find((m) => m.id === c.mediaId)} onClick={run}>
          {busy ? <Loader2 size={12} className="spin" /> : <Wand2 size={12} />} {busy ? 'Procesando…' : c.ramp ? 'Actualizar rampa' : 'Aplicar rampa'}
        </button>
        {c.ramp && (
          <button className="btn sm ghost" disabled={busy} onClick={() => api.del(`/api/projects/${project.id}/clips/${c.id}/ramp`).catch(err)}>
            <X size={12} /> Quitar
          </button>
        )}
      </div>
      {project.media.find((m) => m.id === (c.ramp?.orig.mediaId ?? c.mediaId))?.hasAudio ? (
        <>
          <label className="style-part-row" style={{ marginTop: 8 }}>
            <input type="checkbox" checked={audio} onChange={(e) => setAudio(e.target.checked)} /> Conservar el sonido (acelerado sin voz de ardilla)
          </label>
          <div className="dim" style={{ fontSize: 11.5, lineHeight: 1.45, marginTop: 4 }}>
            {audio ? 'El sonido sigue la misma curva y mantiene su tono.' : 'El clip queda sin sonido durante la rampa: pon la música en otra pista.'}
          </div>
        </>
      ) : null}
    </>
  );
}

function MiniCurve({ points }: { points: RampPoints }) {
  const d = Array.from({ length: 33 }, (_, i) => {
    const x = i / 32;
    return `${i ? 'L' : 'M'}${(x * 56 + 2).toFixed(1)},${(24 - toY(speedAt(points, x)) * 22).toFixed(1)}`;
  }).join(' ');
  return (
    <svg viewBox="0 0 60 26" width="60" height="26">
      <line x1="2" x2="58" y1={24 - toY(1) * 22} y2={24 - toY(1) * 22} stroke="currentColor" strokeOpacity="0.25" strokeDasharray="2 2" />
      <path d={d} fill="none" stroke="#f0a040" strokeWidth="1.6" />
    </svg>
  );
}

// ---------------- Estabilización ----------------

const STRENGTH = [
  { n: 'Suave', v: 0.25 },
  { n: 'Media', v: 0.5 },
  { n: 'Fuerte', v: 0.85 },
];

function StabSection({ project, c }: { project: Project; c?: Clip }) {
  const m = c && project.media.find((x) => x.id === c.mediaId);
  // la información vive en el medio original
  const orig: MediaItem | undefined = m?.derivedKind === 'stab' ? project.media.find((x) => x.id === m.derivedFrom) : m?.derivedKind === 'ramp' ? undefined : m;
  const st = orig?.stab;
  const stable = m?.derivedKind === 'stab';
  const busy = st?.status === 'processing';
  return (
    <>
      <div className="section-label" style={{ justifyContent: 'space-between' }}>
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <Vibrate size={12} /> Estabilizar
        </span>
        {stable && (
          <span className="badge-ok">
            <Check size={10} /> Estable
          </span>
        )}
      </div>
      {!c || !orig ? (
        <div className="dim" style={{ fontSize: 12, lineHeight: 1.45 }}>
          {c?.ramp ? 'Estabiliza el video antes de ponerle una rampa.' : 'Selecciona un clip de video movido. Se suaviza con dos pasadas (análisis y corrección) y se recorta un poco el borde.'}
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {STRENGTH.map((s) => (
              <button
                key={s.n}
                className={`chip ${stable && st?.strength !== undefined && Math.abs(st.strength - s.v) < 0.01 ? 'coral' : ''}`}
                disabled={busy}
                onClick={() => api.post(`/api/projects/${project.id}/media/${orig.id}/stabilize`, { strength: s.v }).catch(err)}
              >
                {s.n}
              </button>
            ))}
            {stable && (
              <button className="chip" disabled={busy} onClick={() => api.post(`/api/projects/${project.id}/media/${orig.id}/unstabilize`).catch(err)}>
                <X size={11} /> Original
              </button>
            )}
          </div>
          {busy && <Progress value={st?.progress ?? 0} label="Estabilizando" />}
          {st?.status === 'error' && <div className="bg-error">{st.error}</div>}
          <div className="dim" style={{ fontSize: 11.5, lineHeight: 1.45, marginTop: 6 }}>
            Se aplica a todas las apariciones de «{orig.name}». Deshacer vuelve al original.
          </div>
        </>
      )}
    </>
  );
}

export function Progress({ value, label }: { value: number; label: string }) {
  return (
    <div className="bg-progress">
      <Loader2 size={11} className="spin" />
      <span>{label}</span>
      <div className="bar">
        <i style={{ width: `${Math.round(value * 100)}%` }} />
      </div>
      <span>{Math.round(value * 100)} %</span>
    </div>
  );
}

// ---------------- Seguimiento ----------------

function FollowSection({ project, c }: { project: Project; c?: Clip }) {
  const [target, setTarget] = useState<'face' | 'person'>('face');
  const [scale, setScale] = useState(false);
  const [busy, setBusy] = useState(false);
  const under = c && project.clips.filter((v) => v.kind === 'video' && v.start < clipEnd(c) && clipEnd(v) > c.start).sort((a, b) => b.dur - a.dur)[0];
  const um = under && project.media.find((m) => m.id === under.mediaId);

  async function follow() {
    setBusy(true);
    try {
      const r = await api.post(`/api/projects/${project.id}/clips/${c!.id}/follow`, { target, scale });
      toast(r.target === 'face' ? 'Ahora sigue a la cara' : 'Ahora sigue a la persona (no se veía bien la cara)');
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="section-label" style={{ justifyContent: 'space-between' }}>
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <ScanFace size={12} /> Seguimiento
        </span>
        {c?.follow && <span className="badge-ok">{c.follow.target === 'face' ? 'Sigue la cara' : 'Sigue a la persona'}</span>}
      </div>
      {!c ? (
        <div className="dim" style={{ fontSize: 12, lineHeight: 1.45 }}>
          Selecciona un texto, sticker o imagen que esté encima de un video: lo pegamos a la cara o a la persona y se mueve con ella.
        </div>
      ) : !under ? (
        <div className="dim" style={{ fontSize: 12 }}>No hay ningún video debajo de ese clip.</div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 5, marginBottom: 6 }}>
            <button className={`chip ${target === 'face' ? 'coral' : ''}`} onClick={() => setTarget('face')}>
              Cara
            </button>
            <button className={`chip ${target === 'person' ? 'coral' : ''}`} onClick={() => setTarget('person')}>
              Persona
            </button>
            <label className="style-part-row" style={{ margin: '0 0 0 6px' }}>
              <input type="checkbox" checked={scale} onChange={(e) => setScale(e.target.checked)} />
              Crece con ella
            </label>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn sm primary" disabled={busy} onClick={follow}>
              {busy ? <Loader2 size={12} className="spin" /> : <ScanFace size={12} />} {busy ? 'Analizando…' : c.follow ? 'Volver a calcular' : 'Seguir'}
            </button>
            {c.follow && (
              <button className="btn sm ghost" disabled={busy} onClick={() => api.del(`/api/projects/${project.id}/clips/${c.id}/follow`).catch(err)}>
                <X size={12} /> Dejar de seguir
              </button>
            )}
          </div>
          {um?.track?.status === 'processing' && <Progress value={um.track.progress ?? 0} label="Buscando caras" />}
          <div className="dim" style={{ fontSize: 11.5, lineHeight: 1.45, marginTop: 6 }}>
            Colócalo primero donde lo quieres respecto a la cara (en el primer fotograma del clip): esa distancia se mantiene.
          </div>
        </>
      )}
    </>
  );
}

// ---------------- Multicámara ----------------

function MulticamSection({ project, sel }: { project: Project; sel: Clip[] }) {
  const playhead = useEditor((s) => s.playhead);
  const [busy, setBusy] = useState<string | null>(null);
  const mc = project.multicam;
  const withAudio = sel.filter((c) => (c.kind === 'video' || c.kind === 'audio') && project.media.find((m) => m.id === c.mediaId)?.hasAudio);
  const active = mc ? activeAngle(mc, playhead) : null;

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      err(e);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="section-label">
        <Video size={12} /> Multicámara
      </div>
      {!mc && (
        <>
          <div className="dim" style={{ fontSize: 12, lineHeight: 1.45, marginBottom: 6 }}>
            Selecciona un clip de cada cámara (con sonido). Los alineamos por el audio, cada uno en su pista, y luego cambias de cámara con las teclas 1, 2, 3…
          </div>
          <button
            className="btn sm primary"
            disabled={withAudio.length < 2 || !!busy}
            onClick={() =>
              run('sync', async () => {
                const r = await api.post(`/api/projects/${project.id}/multicam/sync`, { clipIds: withAudio.map((c) => c.id), group: true });
                const weak = r.results.filter((x: { confidence: number }) => x.confidence < 1.4).length;
                toast(weak ? 'Sincronizado, pero con poca seguridad: revisa que todas las cámaras grabaran lo mismo' : `Sincronizadas ${r.results.length + 1} cámaras`, weak ? 'error' : 'info');
              })
            }
          >
            {busy === 'sync' ? <Loader2 size={12} className="spin" /> : <Video size={12} />} Sincronizar {withAudio.length >= 2 ? `${withAudio.length} cámaras` : ''}
          </button>
        </>
      )}
      {mc && (
        <>
          <div className="angles">
            {mc.trackIds.map((tid, i) => {
              const t = project.tracks.find((x) => x.id === tid);
              return (
                <button key={tid} className={`angle ${active === tid ? 'on' : ''}`} onClick={() => apply({ op: 'multicamCut', f: get().playhead, trackId: tid })} title={`Cambiar a esta cámara en el cabezal (tecla ${i + 1})`}>
                  <kbd>{i + 1}</kbd>
                  {t?.name ?? tid}
                </button>
              );
            })}
          </div>
          <div className="dim" style={{ fontSize: 11.5, lineHeight: 1.45, margin: '6px 0' }}>
            {mc.cuts.length - 1} cortes. Reproduce y pulsa 1–{mc.trackIds.length} para cambiar de cámara en directo.
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button className="btn sm" disabled={!!busy} onClick={() => run('auto', () => api.post(`/api/projects/${project.id}/multicam/auto`, { minShot: 2 }))}>
              {busy === 'auto' ? <Loader2 size={12} className="spin" /> : <Wand2 size={12} />} Cortes automáticos (quien habla)
            </button>
            <button className="btn sm ghost" onClick={() => apply({ op: 'setMulticam', multicam: { trackIds: mc.trackIds, cuts: [{ f: 0, trackId: mc.trackIds[0] }] } }, 'Borrar cortes')}>
              Borrar cortes
            </button>
            <button className="btn sm ghost" onClick={() => apply({ op: 'setMulticam', multicam: null })}>
              <X size={12} /> Deshacer grupo
            </button>
          </div>
        </>
      )}
    </>
  );
}
