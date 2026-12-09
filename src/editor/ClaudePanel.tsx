import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Check, CircleSlash, Layers, Loader2, RotateCcw, Sparkles, Square, Undo2, X, TriangleAlert } from 'lucide-react';
import { VariantCards } from './Variants';
import { fmtTime } from '../../shared/ops';
import type { ClaudeMessage, ClaudeRun } from '../../shared/types';
import { api, set, toast, useEditor } from '../state';

const QUICK = [
  { label: 'Quitar silencios', text: 'Quita los silencios y pausas largas, dejando un poco de aire para que no se sienta cortado.' },
  { label: 'Más dinámico', text: 'Hazlo más dinámico: cortes más seguidos y zooms suaves en las frases clave.' },
  { label: 'Título animado', text: 'Agrega un título animado corto con la idea principal, resaltando la palabra clave.' },
  { label: 'Agregar captions', text: 'Agrega captions frase a frase sincronizados con la voz, resaltando la palabra más importante de cada frase.' },
  { label: 'Zoom de énfasis', text: 'Agrega zooms de énfasis sutiles donde la persona dice algo importante.' },
];

export function ClaudePanel() {
  const claude = useEditor((s) => s.claude);
  const status = useEditor((s) => s.status);
  const range = useEditor((s) => s.range);
  const fps = useEditor((s) => s.project!.fps);
  const pid = useEditor((s) => s.project!.id);
  const whisper = useEditor((s) => s.status?.whisper);
  const hasTranscript = useEditor((s) => s.project!.media.some((m) => m.transcriptStatus === 'ready'));
  const focusTick = useEditor((s) => s.composerFocus);
  const series = useEditor((s) => s.project!.series);
  const hasMedia = useEditor((s) => s.project!.media.length > 0);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  /** cuántas opciones pedir (1 = editar directamente) */
  const [n, setN] = useState(1);
  const box = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const preparing = claude?.variantSets?.some((s) => s.status === 'running') ?? false;
  const running = (claude?.runs.some((r) => r.status === 'running') ?? false) || preparing;

  useEffect(() => {
    if (focusTick) box.current?.focus();
  }, [focusTick]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' });
  }, [claude?.messages.length, claude?.runs.at(-1)?.steps.length, claude?.runs.at(-1)?.status]);

  async function send(msg = text) {
    const t = msg.trim();
    if (!t || running) return;
    setSending(true);
    try {
      if (n > 1) await api.post(`/api/projects/${pid}/claude/variants`, { text: t, range: range ?? undefined, n });
      else await api.post(`/api/projects/${pid}/claude`, { text: t, range: range ?? undefined });
      setText('');
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setSending(false);
    }
  }

  const runs = new Map((claude?.runs ?? []).map((r) => [r.id, r]));

  return (
    <aside className="area-claude panel">
      <div className="panel-head" style={{ paddingBottom: 10 }}>
        <span className="claude-logo">
          <Sparkles size={16} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="panel-title">Claude</div>
          <div className="dim" style={{ fontSize: 11.5 }}>
            {status?.claude ? `Claude Code ${status.claude} · tu suscripción` : 'Claude Code no encontrado'}
          </div>
        </div>
        <button className="btn ghost icon sm" title="Conversación nueva" disabled={running} onClick={() => api.post(`/api/projects/${pid}/claude/reset`)}>
          <RotateCcw size={14} />
        </button>
      </div>

      <div className="msgs scroll" ref={list}>
        {series && !series.built && (
          <div className="episode-card">
            <div style={{ fontWeight: 600 }}>
              <span>{`Capítulo ${series.n}`}</span> · <span data-no-i18n>{series.topic}</span>
            </div>
            <div className="dim" style={{ fontSize: 12 }}>
              {hasMedia ? 'Cuando tengas todo el material importado, Claude monta el capítulo siguiendo la serie.' : 'Importa el material del capítulo en Medios; luego Claude lo monta siguiendo la serie.'}
            </div>
            <button
              className="btn sm primary"
              style={{ alignSelf: 'flex-start' }}
              disabled={running || !hasMedia}
              onClick={() => api.post(`/api/projects/${pid}/series/build`, { options: n }).catch((e) => toast(e instanceof Error ? e.message : String(e), 'error'))}
            >
              <Sparkles size={13} /> {n > 1 ? `Montar el capítulo (${n} opciones)` : 'Montar el capítulo'}
            </button>
          </div>
        )}
        {!claude?.messages.length && !series && (
          <div className="empty" style={{ textAlign: 'left', padding: '6px 2px' }}>
            <div style={{ color: 'var(--text-2)', marginBottom: 8 }}>Pídeme cambios sobre todo el video o sobre un trozo.</div>
            <div>1. Selecciona un rango en el timeline (arrastra sobre las pistas) o en la transcripción.</div>
            <div>2. Escribe lo que quieres o usa una sugerencia.</div>
            <div>3. Mira el resultado y acéptalo o deshazlo con un clic.</div>
          </div>
        )}
        {claude?.messages.map((m) =>
          m.variantSetId ? (
            <VariantCards key={m.id} set={claude.variantSets?.find((s) => s.id === m.variantSetId)} pid={pid} />
          ) : (
            <Message key={m.id} m={m} run={m.runId ? runs.get(m.runId) : undefined} fps={fps} pid={pid} />
          ),
        )}
      </div>

      {!whisper && !hasTranscript && (
        <div className="dim" style={{ fontSize: 11.5, padding: '0 14px 8px', display: 'flex', gap: 6 }}>
          <TriangleAlert size={13} style={{ flexShrink: 0, marginTop: 1 }} color="var(--amber)" />
          Sin transcripción local, Claude no puede leer lo que se dice; solo ve fotogramas y silencios.
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '0 12px 8px' }}>
        {QUICK.map((q) => (
          <button key={q.label} className="chip" disabled={running} onClick={() => send(q.text)}>
            {q.label}
          </button>
        ))}
      </div>

      <div className={`composer ${range ? 'has-range' : ''}`}>
        {range && (
          <span className="chip coral mono" style={{ marginBottom: 6, fontSize: 11 }}>
            {fmtTime(range.start, fps, true)} – {fmtTime(range.end, fps, true)}
            <X size={12} style={{ cursor: 'pointer' }} onClick={() => set({ range: null })} />
          </span>
        )}
        <textarea
          ref={box}
          value={text}
          placeholder={range ? 'Pídele algo a Claude sobre este rango…' : 'Pídele algo a Claude… (Ctrl K)'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="options-picker" title="Cuántas opciones distintas preparar para elegir con vista previa">
            <Layers size={12} />
            {[1, 2, 3, 4].map((k) => (
              <button key={k} className={n === k ? 'on' : ''} onClick={() => setN(k)}>
                {k}
              </button>
            ))}
          </span>
          <span style={{ flex: 1 }} />
          {preparing ? (
            <span className="dim" style={{ fontSize: 11.5 }}>
              <Loader2 size={12} className="spin" /> Preparando opciones…
            </span>
          ) : running ? (
            <button className="btn sm" onClick={() => api.post(`/api/projects/${pid}/claude/stop`)}>
              <Square size={11} fill="currentColor" /> Detener
            </button>
          ) : (
            <button className="btn sm primary" disabled={!text.trim() || sending || !status?.claude} onClick={() => send()}>
              {sending ? <Loader2 size={13} className="spin" /> : <ArrowUp size={13} />} Enviar
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}

function Message({ m, run, fps, pid }: { m: ClaudeMessage; run?: ClaudeRun; fps: number; pid: string }) {
  if (m.role === 'system') return <div className="msg-sys">{m.text}</div>;
  if (m.role === 'user')
    return (
      <div className="msg-user">
        {m.range && (
          <span className="chip coral mono" style={{ fontSize: 10.5 }}>
            {fmtTime(m.range.start, fps)} – {fmtTime(m.range.end, fps)}
          </span>
        )}
        <div className="bubble" data-no-i18n>{m.text}</div>
      </div>
    );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {run && (run.status === 'running' || run.steps.length > 0) && <Steps run={run} pid={pid} />}
      {m.text && <div className="msg-ai" data-no-i18n>{m.text}</div>}
      {run && run.status !== 'running' && run.changes > 0 && <Result run={run} pid={pid} />}
      {run?.status === 'error' && run.error && !m.text.includes(run.error) && (
        <div className="card" style={{ borderColor: 'rgba(242,118,106,.5)', fontSize: 12 }}>
          <CircleSlash size={12} color="var(--coral)" style={{ verticalAlign: -1 }} /> {run.error}
        </div>
      )}
    </div>
  );
}

function Steps({ run, pid }: { run: ClaudeRun; pid: string }) {
  const done = run.steps.filter((s) => s.status !== 'running').length;
  const live = run.status === 'running';
  return (
    <div className={`card ${live ? 'violet' : ''}`}>
      {live && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, fontWeight: 600 }}>
          <Loader2 size={13} className="spin" color="var(--violet)" /> Trabajando
          <span style={{ flex: 1 }} />
          <button className="btn ghost sm" style={{ height: 22 }} onClick={() => api.post(`/api/projects/${pid}/claude/stop`)}>
            Detener
          </button>
        </div>
      )}
      {run.steps.map((s) => (
        <div key={s.id} className={`step ${s.status}`}>
          {s.status === 'running' ? (
            <Loader2 size={13} className="spin" color="var(--violet)" />
          ) : s.status === 'error' ? (
            <X size={13} color="var(--coral)" />
          ) : (
            <Check size={13} color="var(--green)" />
          )}
          <span style={{ fontWeight: s.status === 'running' ? 600 : 400 }}>{s.label}</span>
        </div>
      ))}
      {live && run.steps.length === 0 && <div className="step">Pensando…</div>}
      {live && (
        <>
          <div className="progress">
            <div style={{ width: `${run.steps.length ? Math.max(8, (done / (run.steps.length + 1)) * 100) : 6}%` }} />
          </div>
          <div className="dim" style={{ fontSize: 11 }}>Puedes seguir mirando y editando mientras trabaja.</div>
        </>
      )}
    </div>
  );
}

function Result({ run, pid }: { run: ClaudeRun; pid: string }) {
  const resolve = (resolution: 'accepted' | 'reverted') =>
    api.post(`/api/projects/${pid}/claude/resolve`, { runId: run.id, resolution }).catch((e) => toast(e.message, 'error'));
  if (run.resolution) {
    return (
      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
        {run.resolution === 'accepted' ? <Check size={14} color="var(--green)" /> : <Undo2 size={14} color="var(--muted)" />}
        {run.resolution === 'accepted' ? `Aceptado · ${run.changes} cambios` : 'Cambios deshechos'}
      </div>
    );
  }
  return (
    <div className="card violet">
      <div style={{ fontWeight: 600, marginBottom: 2 }}>
        {run.changes === 1 ? '1 cambio de Claude' : `${run.changes} cambios de Claude`}
      </div>
      <div className="dim" style={{ fontSize: 11.5, marginBottom: 8 }}>Marcados en violeta en el timeline. Revísalos en el visor.</div>
      <div style={{ display: 'flex', gap: 6 }}>
        <button className="btn sm violet" onClick={() => resolve('accepted')}>
          <Check size={13} /> Aceptar
        </button>
        <button className="btn sm" onClick={() => resolve('reverted')}>
          <Undo2 size={13} /> Deshacer todo
        </button>
      </div>
    </div>
  );
}
