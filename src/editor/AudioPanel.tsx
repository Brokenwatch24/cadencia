// Panel de audio: normalizar a LUFS, ducking de música bajo la voz, voz limpia y golpes del ritmo.
import { useEffect, useState } from 'react';
import { Activity, AudioLines, Gauge, Loader2, Mic, Music, Sparkles, Waves } from 'lucide-react';
import { isMusicClip, speechSpans } from '../../shared/audio';
import type { MediaItem } from '../../shared/types';
import { api, toast, useEditor } from '../state';

const TARGETS = [
  { v: -14, n: 'Redes', d: 'TikTok, Reels, YouTube' },
  { v: -16, n: 'Podcast', d: 'Spotify, Apple' },
  { v: -23, n: 'TV', d: 'EBU R128' },
];

const err = (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error');

export function AudioPanel() {
  const project = useEditor((s) => s.project)!;
  const pid = project.id;
  const [target, setTarget] = useState(-14);
  const [duck, setDuck] = useState(-12);
  const [busy, setBusy] = useState<string | null>(null);

  const sound = project.media.filter((m) => m.hasAudio && m.status === 'ready');
  const missing = sound.filter((m) => m.loudness == null);
  const music = project.clips.filter((c) => isMusicClip(project, c));
  const ducked = music.some((c) => c.keyframes.volume?.length);
  const hasVoice = speechSpans(project).length > 0;

  // medir lo que falte al abrir el panel
  useEffect(() => {
    if (missing.length) api.post(`/api/projects/${pid}/audio/analyze`, {}).catch(() => undefined);
  }, [pid, missing.length]);

  async function act(key: string, fn: () => Promise<void>) {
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
      <div className="panel-head">
        <AudioLines size={16} />
        <span className="panel-title">Audio</span>
      </div>
      <div className="panel-body scroll">
        {/* ---------- Normalizar ---------- */}
        <div className="section-label" style={{ marginTop: 4 }}>
          <Gauge size={12} /> Volumen parejo
        </div>
        <div className="chips" style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
          {TARGETS.map((t) => (
            <button key={t.v} className={`chip ${target === t.v ? 'coral' : ''}`} title={t.d} onClick={() => setTarget(t.v)}>
              {t.n} · {t.v}
            </button>
          ))}
        </div>
        <button
          className="btn sm primary"
          disabled={!!busy || !sound.length}
          onClick={() =>
            act('norm', async () => {
              const r = await api.post(`/api/projects/${pid}/audio/normalize`, { target });
              toast(r.missing.length ? `Normalicé ${r.clips} clips · falta medir: ${r.missing.join(', ')}` : `${r.clips} clips a ${target} LUFS`);
            })
          }
        >
          {busy === 'norm' ? <Loader2 size={12} className="spin" /> : <Gauge size={12} />} Normalizar a {target} LUFS
        </button>
        <div className="dim" style={{ fontSize: 11.5, margin: '6px 0 2px', lineHeight: 1.45 }}>
          Ajusta la ganancia de cada clip según lo fuerte que suena de verdad. Si hay voz, la música queda 8 dB por debajo.
        </div>
        <div style={{ marginTop: 6 }}>
          {sound.map((m) => (
            <div key={m.id} className="audio-row">
              {m.kind === 'audio' ? <Music size={12} className="dim" /> : <Mic size={12} className="dim" />}
              <span className="name">{m.name}</span>
              <span className="mono dim">{m.loudness == null ? 'midiendo…' : `${m.loudness.toFixed(1)} LUFS`}</span>
            </div>
          ))}
        </div>

        {/* ---------- Ducking ---------- */}
        <div className="section-label">
          <Waves size={12} /> Música bajo la voz
        </div>
        {!music.length ? (
          <div className="dim" style={{ fontSize: 12 }}>Pon música en la pista «Música» para usar el ducking.</div>
        ) : (
          <>
            <div className="prop-row">
              <label>Bajar</label>
              <input type="range" min={-24} max={-4} step={1} value={duck} onChange={(e) => setDuck(Number(e.target.value))} />
              <span className="val">{duck} dB</span>
              <span />
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <button
                className="btn sm primary"
                disabled={!!busy || !hasVoice}
                title={hasVoice ? undefined : 'Hace falta voz transcrita en el timeline'}
                onClick={() =>
                  act('duck', async () => {
                    const r = await api.post(`/api/projects/${pid}/audio/duck`, { amount: duck });
                    toast(r.clips === 1 ? 'Música ajustada en 1 clip' : `Música ajustada en ${r.clips} clips`);
                  })
                }
              >
                <Waves size={12} /> {ducked ? 'Rehacer' : 'Aplicar'}
              </button>
              {ducked && (
                <button className="btn sm" disabled={!!busy} onClick={() => act('unduck', () => api.post(`/api/projects/${pid}/audio/duck`, { amount: null }))}>
                  Quitar
                </button>
              )}
            </div>
            <div className="dim" style={{ fontSize: 11.5, marginTop: 6, lineHeight: 1.45 }}>
              Crea keyframes de volumen en la música: baja cuando hablas y sube en las pausas. Puedes retocarlos en el inspector.
            </div>
          </>
        )}

        {/* ---------- Voz limpia ---------- */}
        <div className="section-label">
          <Sparkles size={12} /> Limpiar voz
        </div>
        {sound.filter((m) => m.kind === 'video' || m.transcript?.length).map((m) => (
          <CleanRow key={m.id} m={m} pid={pid} />
        ))}
        <div className="dim" style={{ fontSize: 11.5, marginTop: 4, lineHeight: 1.45 }}>
          Quita ruido de fondo y zumbidos graves, suaviza las eses y empareja la voz. Se procesa una vez en tu PC.
        </div>

        {/* ---------- Ritmo ---------- */}
        <div className="section-label">
          <Activity size={12} /> Golpes del ritmo
        </div>
        {sound.map((m) => (
          <div key={m.id} className="audio-row">
            {m.kind === 'audio' ? <Music size={12} className="dim" /> : <Mic size={12} className="dim" />}
            <span className="name">{m.name}</span>
            {m.beatStatus === 'processing' ? (
              <Loader2 size={12} className="spin dim" />
            ) : m.beats ? (
              <span className="mono dim" title={`${m.beats.length} golpes`}>
                {m.bpm} BPM
              </span>
            ) : (
              <button className="btn sm ghost" style={{ height: 22 }} onClick={() => act(`b${m.id}`, () => api.post(`/api/projects/${pid}/media/${m.id}/beats`, {}))}>
                Detectar
              </button>
            )}
          </div>
        ))}
        <div className="dim" style={{ fontSize: 11.5, margin: '6px 0 14px', lineHeight: 1.45 }}>
          Los golpes aparecen como marcas en el clip (los fuertes, más altos) y el imán corta y encaja sobre ellos. Pídele a Claude «corta al ritmo».
        </div>
      </div>
    </>
  );
}

function CleanRow({ m, pid }: { m: MediaItem; pid: string }) {
  const st = m.clean?.status;
  const on = !!m.clean?.on;
  return (
    <label className="audio-row" style={{ cursor: st === 'processing' ? 'wait' : 'pointer' }}>
      <input
        type="checkbox"
        checked={on}
        disabled={st === 'processing'}
        onChange={(e) =>
          api
            .post(`/api/projects/${pid}/media/${m.id}/clean`, { on: e.target.checked })
            .then(() => e.target.checked && toast(`Voz limpia en ${m.name}`))
            .catch(err)
        }
      />
      <span className="name">{m.name}</span>
      {st === 'processing' && (
        <span className="dim" style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}>
          <Loader2 size={11} className="spin" /> limpiando
        </span>
      )}
      {st === 'error' && <span style={{ fontSize: 11, color: 'var(--red, #f2766a)' }}>falló</span>}
    </label>
  );
}
