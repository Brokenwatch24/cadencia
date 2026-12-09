// Opciones de Claude: tarjetas en el chat y vista previa para comparar antes de aplicar una.
import { useEffect, useMemo, useState } from 'react';
import { Player } from '@remotion/player';
import { Check, ChevronLeft, ChevronRight, Eye, Layers, Loader2, Trash2, TriangleAlert, X } from 'lucide-react';
import { projectDuration } from '../../shared/ops';
import { ASPECTS, type Project, type VariantSet } from '../../shared/types';
import { Main } from '../remotion/Main';
import { api, toast } from '../state';

export function VariantCards({ set: s, pid }: { set?: VariantSet; pid: string }) {
  const [preview, setPreview] = useState<number | null>(null);
  if (!s) return null;
  const open = s.status === 'running' || s.status === 'ready';
  const pick = (i: number) =>
    api
      .post(`/api/projects/${pid}/claude/variants/${s.id}/pick`, { index: i })
      .then(() => setPreview(null))
      .catch((e) => toast(e instanceof Error ? e.message : String(e), 'error'));

  return (
    <div className="variants">
      <div className="variants-head">
        <Layers size={13} />
        <span>{s.status === 'running' ? 'Preparando opciones…' : s.status === 'ready' ? 'Elige una opción' : s.status === 'picked' ? `Elegiste la opción ${(s.picked ?? 0) + 1}` : 'Opciones descartadas'}</span>
      </div>
      {open && (
        <div className="variants-grid">
          {s.options.map((o, i) => (
            <div key={i} className={`variant ${o.status}`}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="variant-n">{i + 1}</span>
                <span className="dim" style={{ fontSize: 11, flex: 1, minWidth: 0 }}>
                  {o.angle}
                </span>
              </div>
              <div style={{ fontSize: 12, minHeight: 32 }}>
                {o.status === 'running' ? (
                  <span className="dim">
                    <Loader2 size={12} className="spin" /> {`${o.steps} pasos…`}
                  </span>
                ) : o.status === 'error' || o.status === 'stopped' ? (
                  <span style={{ color: 'var(--coral)' }}>
                    <TriangleAlert size={12} /> {o.error || 'No pudo terminar'}
                  </span>
                ) : (
                  <span data-no-i18n className="variant-reply">
                    {o.reply}
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', gap: 5 }}>
                <button className="btn sm" disabled={!o.projectId} onClick={() => setPreview(i)}>
                  <Eye size={12} /> Ver
                </button>
                <button className="btn sm primary" disabled={o.status !== 'done'} onClick={() => pick(i)}>
                  <Check size={12} /> Usar esta
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {open && (
        <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => api.post(`/api/projects/${pid}/claude/variants/${s.id}/discard`)}>
          <Trash2 size={12} /> Descartar todas
        </button>
      )}
      {preview !== null && open && <VariantPreview set={s} index={preview} onIndex={setPreview} onPick={pick} onClose={() => setPreview(null)} />}
    </div>
  );
}

function VariantPreview({ set: s, index, onIndex, onPick, onClose }: { set: VariantSet; index: number; onIndex: (i: number) => void; onPick: (i: number) => void; onClose: () => void }) {
  const o = s.options[index];
  const [project, setProject] = useState<Project | null>(null);

  // se recarga cuando la opción avanza (Claude sigue editando la copia)
  useEffect(() => {
    let alive = true;
    const load = () =>
      o.projectId &&
      api
        .get(`/api/projects/${o.projectId}`)
        .then((r) => alive && setProject(r.project))
        .catch(() => undefined);
    load();
    const t = o.status === 'running' ? setInterval(load, 2500) : undefined;
    return () => {
      alive = false;
      if (t) clearInterval(t);
    };
  }, [o.projectId, o.status, o.steps]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') onIndex((index + 1) % s.options.length);
      if (e.key === 'ArrowLeft') onIndex((index - 1 + s.options.length) % s.options.length);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [index, s.options.length, onClose, onIndex]);

  const inputProps = useMemo(() => ({ project: project! }), [project]);
  const { w, h } = ASPECTS[project?.aspect ?? '9:16'];
  const duration = project ? Math.max(1, projectDuration(project)) : 1;
  const k = Math.min(760 / w, 520 / h);
  const size = { width: Math.round(w * k), height: Math.round(h * k) };
  // con un rango marcado se reproduce ese trozo (con un poco de margen)
  const fps = project?.fps ?? 30;
  const inF = s.range ? Math.max(0, s.range.start - fps) : 0;
  const outF = s.range ? Math.min(duration - 1, s.range.end + fps) : duration - 1;

  return (
    <div className="modal-back" onPointerDown={onClose}>
      <div className="panel" style={{ padding: 16, gap: 10, width: 'min(900px, 94vw)' }} onPointerDown={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="variant-n">{index + 1}</span>
          <span className="panel-title" style={{ fontSize: 15 }}>
            {`Opción ${index + 1} de ${s.options.length}`}
          </span>
          <span className="dim" style={{ fontSize: 12, flex: 1 }}>
            {o.angle}
          </span>
          <button className="btn ghost icon sm" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'center' }}>
          <button className="btn ghost icon" title="Opción anterior (←)" onClick={() => onIndex((index - 1 + s.options.length) % s.options.length)}>
            <ChevronLeft size={18} />
          </button>
          <div style={{ ...size, background: '#000', borderRadius: 8, overflow: 'hidden', display: 'grid', placeItems: 'center' }} data-no-i18n>
            {project ? (
              <Player
                key={`${o.projectId}-${project.aspect}`}
                component={Main}
                inputProps={inputProps}
                durationInFrames={duration}
                fps={project.fps}
                compositionWidth={w}
                compositionHeight={h}
                style={size}
                controls
                autoPlay
                loop
                inFrame={inF}
                outFrame={outF}
                initialFrame={inF}
                acknowledgeRemotionLicense
              />
            ) : (
              <Loader2 className="spin" size={20} />
            )}
          </div>
          <button className="btn ghost icon" title="Opción siguiente (→)" onClick={() => onIndex((index + 1) % s.options.length)}>
            <ChevronRight size={18} />
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
          <div style={{ flex: 1, fontSize: 12.5, maxHeight: 96, overflow: 'auto', whiteSpace: 'pre-wrap' }} className="muted scroll">
            {o.status === 'running' ? (
              <span>
                <Loader2 size={12} className="spin" /> Claude sigue preparando esta opción…
              </span>
            ) : (
              <span data-no-i18n>{o.reply}</span>
            )}
          </div>
          <button className="btn primary" disabled={o.status !== 'done'} onClick={() => onPick(index)}>
            <Check size={14} /> Usar esta opción
          </button>
        </div>
      </div>
    </div>
  );
}
