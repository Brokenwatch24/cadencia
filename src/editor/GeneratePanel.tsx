// Panel Generar: conexión con ElevenLabs (llave fuera del proyecto, siempre enmascarada)
// y generación de voz en off, música y efectos que se colocan en el cabezal o en el rango; y renders 3D con Blender.
import { useEffect, useState } from 'react';
import { KeyRound, Loader2, Mic, Music, Play, Sparkles, Trash2, Volume2, Zap } from 'lucide-react';
import { projectDuration } from '../../shared/ops';
import { api, toast, useEditor } from '../state';
import { locale } from '../i18n';
import { Render3DSection } from './Render3D';

interface Conn {
  provider: string;
  set: boolean;
  masked?: string;
  source?: string;
}
interface Voice {
  id: string;
  name: string;
  labels: string;
  preview?: string;
}
type Kind = 'voice' | 'music' | 'sfx';

const MUSIC_IDEAS = ['Lo-fi relajado para vlog, 85 BPM', 'Trap enérgico para reel, bajos fuertes', 'Acústico cálido y optimista', 'Electrónica motivacional que crece', 'Cinemático épico con cuerdas'];
const SFX_IDEAS = ['fast whoosh transition', 'deep cinematic impact', 'cartoon pop', 'riser build-up', 'camera shutter click', 'notification ding', 'record scratch', 'crowd laughing'];

const err = (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error');

export function GeneratePanel() {
  const [conn, setConn] = useState<Conn | null>(null);
  const [credits, setCredits] = useState<{ used: number; limit: number; tier: string } | null>(null);
  const [editing, setEditing] = useState(false);

  const load = () =>
    api
      .get('/api/connections')
      .then((l: Conn[]) => {
        const c = l.find((x) => x.provider === 'elevenlabs') ?? null;
        setConn(c);
        if (c?.set) api.get('/api/gen/credits').then(setCredits).catch(() => setCredits(null));
      })
      .catch(err);
  useEffect(() => void load(), []);

  return (
    <>
      <div className="panel-head">
        <Sparkles size={16} />
        <span className="panel-title">Generar</span>
      </div>
      <div className="panel-body scroll">
        <div className="section-label" style={{ marginTop: 4 }}>
          <KeyRound size={12} /> Conexiones
        </div>
        {conn === null ? (
          <div className="dim">Cargando…</div>
        ) : !conn.set || editing ? (
          <KeyForm
            onSaved={(c) => {
              setEditing(false);
              setCredits(c);
              load();
            }}
            onCancel={conn.set ? () => setEditing(false) : undefined}
          />
        ) : (
          <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px' }}>
            <span className="dot" style={{ background: 'var(--green)' }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600 }}>ElevenLabs</div>
              <div className="mono dim" style={{ fontSize: 11 }}>
                {conn.masked}
                {credits ? ` · ${Math.max(0, credits.limit - credits.used).toLocaleString(locale())} créditos` : ''}
              </div>
            </div>
            <button className="btn sm ghost" onClick={() => setEditing(true)}>
              Cambiar
            </button>
            {conn.source === 'archivo' && (
              <button
                className="btn sm ghost icon"
                title="Quitar la llave de este PC"
                onClick={() =>
                  api
                    .del('/api/connections/elevenlabs')
                    .then(() => (toast('Llave quitada'), load()))
                    .catch(err)
                }
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        )}
        {conn?.set && !editing && <Generator onCredits={() => api.get('/api/gen/credits').then(setCredits).catch(() => undefined)} />}
        <Render3DSection />
      </div>
    </>
  );
}

function KeyForm({ onSaved, onCancel }: { onSaved: (credits: any) => void; onCancel?: () => void }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const r = await api.put('/api/connections/elevenlabs', { key });
      setKey('');
      toast('ElevenLabs conectado');
      onSaved(r.credits);
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <b style={{ fontSize: 13 }}>Conecta ElevenLabs</b>
      <div className="dim" style={{ fontSize: 11.5, lineHeight: 1.45 }}>
        Crea una llave en elevenlabs.io → Developers → API Keys (con permisos de texto a voz, efectos, música y voces). Se guarda solo en este PC,
        fuera de tus proyectos y estilos, y nunca se muestra entera.
      </div>
      <input
        className="input mono"
        type="password"
        autoComplete="off"
        placeholder="sk_…"
        value={key}
        onChange={(e) => setKey(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && key && save()}
      />
      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
        {onCancel && (
          <button className="btn sm" onClick={onCancel}>
            Cancelar
          </button>
        )}
        <button className="btn sm primary" disabled={busy || key.trim().length < 20} onClick={save}>
          {busy ? <Loader2 size={12} className="spin" /> : <KeyRound size={12} />} Probar y guardar
        </button>
      </div>
    </div>
  );
}

function Generator({ onCredits }: { onCredits: () => void }) {
  const project = useEditor((s) => s.project)!;
  const playhead = useEditor((s) => s.playhead);
  const range = useEditor((s) => s.range);
  const [kind, setKind] = useState<Kind>('voice');
  const [text, setText] = useState('');
  const [voiceList, setVoiceList] = useState<Voice[] | null>(null);
  const [voiceId, setVoiceId] = useState('');
  const [model, setModel] = useState('eleven_multilingual_v2');
  const [seconds, setSeconds] = useState<number | ''>('');
  const [busy, setBusy] = useState(false);
  const fps = project.fps;
  const at = range ? range.start : playhead;

  useEffect(() => {
    if (kind === 'voice' && !voiceList)
      api
        .get('/api/gen/voices')
        .then((l: Voice[]) => {
          setVoiceList(l);
          if (l[0]) setVoiceId((v) => v || l[0].id);
        })
        .catch((e) => (setVoiceList([]), err(e)));
  }, [kind, voiceList]);

  // duración sugerida: el rango marcado o todo el video (música)
  const suggested = kind === 'music' ? Math.max(10, Math.min(300, Math.round((range ? range.end - range.start : projectDuration(project) || 30 * fps) / fps))) : kind === 'sfx' ? undefined : undefined;

  async function go() {
    setBusy(true);
    try {
      await api.post(`/api/projects/${project.id}/generate`, {
        kind,
        text,
        voiceId: kind === 'voice' ? voiceId : undefined,
        model: kind === 'voice' ? model : undefined,
        seconds: seconds === '' ? suggested : seconds,
        at,
      });
      toast(kind === 'voice' ? 'Voz generada en el timeline' : kind === 'music' ? 'Música generada en el timeline' : 'Efecto generado en el timeline');
      onCredits();
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  }

  const voice = voiceList?.find((v) => v.id === voiceId);
  const recent = project.media.filter((m) => m.gen).slice(-6).reverse();

  return (
    <>
      <div className="seg" style={{ display: 'flex', gap: 4, margin: '14px 0 10px' }}>
        {(
          [
            ['voice', Mic, 'Voz'],
            ['music', Music, 'Música'],
            ['sfx', Zap, 'Efectos'],
          ] as const
        ).map(([k, Icon, n]) => (
          <button key={k} className={`chip ${kind === k ? 'coral' : ''}`} style={{ flex: 1, justifyContent: 'center' }} onClick={() => (setKind(k), setSeconds(''))}>
            <Icon size={12} /> {n}
          </button>
        ))}
      </div>

      <textarea
        className="input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={
          kind === 'voice'
            ? 'Texto para la voz en off…'
            : kind === 'music'
              ? 'Describe la música: género, ánimo, instrumentos, tempo…'
              : 'Describe el efecto (mejor en inglés): fast whoosh, deep impact…'
        }
        style={{ height: kind === 'voice' ? 96 : 64, padding: 8, resize: 'vertical', width: '100%' }}
      />

      {kind !== 'voice' && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, margin: '6px 0' }}>
          {(kind === 'music' ? MUSIC_IDEAS : SFX_IDEAS).map((i) => (
            <button key={i} className="chip" style={{ height: 22, fontSize: 11 }} onClick={() => setText(i)}>
              {i}
            </button>
          ))}
        </div>
      )}

      {kind === 'voice' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <select className="input" value={voiceId} onChange={(e) => setVoiceId(e.target.value)} style={{ flex: 1, minWidth: 0 }}>
              {voiceList === null && <option>Cargando voces…</option>}
              {voiceList?.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                  {v.labels ? ` — ${v.labels}` : ''}
                </option>
              ))}
            </select>
            {voice?.preview && (
              <button className="btn sm ghost icon" title="Escuchar la voz" onClick={() => new Audio(voice.preview).play()}>
                <Volume2 size={13} />
              </button>
            )}
          </div>
          <select className="input" value={model} onChange={(e) => setModel(e.target.value)}>
            <option value="eleven_multilingual_v2">Multilingüe v2 · natural</option>
            <option value="eleven_v3">v3 · más expresiva</option>
            <option value="eleven_flash_v2_5">Flash 2.5 · rápida y barata</option>
          </select>
        </div>
      )}

      {kind !== 'voice' && (
        <div className="prop-row">
          <label>Duración</label>
          <input
            type="range"
            min={kind === 'music' ? 10 : 0.5}
            max={kind === 'music' ? 300 : 22}
            step={kind === 'music' ? 5 : 0.5}
            value={seconds === '' ? (suggested ?? 2) : seconds}
            onChange={(e) => setSeconds(Number(e.target.value))}
          />
          <span className="val">{seconds === '' ? (suggested ? `${suggested} s` : 'auto') : `${seconds} s`}</span>
          <span />
        </div>
      )}

      <button className="btn primary" style={{ width: '100%', marginTop: 8, justifyContent: 'center' }} disabled={busy || !text.trim()} onClick={go}>
        {busy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
        {busy ? 'Generando…' : `Generar en ${fmtSec(at / fps)}`}
      </button>
      <div className="dim" style={{ fontSize: 11.5, marginTop: 6, lineHeight: 1.45 }}>
        {`Se coloca en ${range ? 'el inicio del rango marcado' : 'el cabezal'}, en una pista «${kind === 'voice' ? 'Voz' : kind === 'music' ? 'Música' : 'SFX'}» libre. Gasta créditos de tu cuenta de ElevenLabs.`}
      </div>

      {recent.length > 0 && (
        <>
          <div className="section-label">Generados en este proyecto</div>
          {recent.map((m) => (
            <div key={m.id} className="audio-row" title={m.gen!.prompt}>
              {m.gen!.kind === 'voice' ? <Mic size={12} className="dim" /> : m.gen!.kind === 'music' ? <Music size={12} className="dim" /> : <Zap size={12} className="dim" />}
              <span className="name">{m.gen!.prompt}</span>
              {m.proxyUrl && (
                <button className="btn sm ghost icon" style={{ height: 22 }} title="Escuchar" onClick={() => new Audio(m.proxyUrl).play()}>
                  <Play size={11} />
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
