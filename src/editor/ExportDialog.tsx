import { useState } from 'react';
import { CheckCircle2, CircleSlash, Download, FolderOpen, Loader2, X } from 'lucide-react';
import { fmtTime, projectDuration } from '../../shared/ops';
import { ASPECTS } from '../../shared/types';
import { api, toast, useEditor } from '../state';

const RES = [
  { label: '720p', scale: 2 / 3 },
  { label: '1080p', scale: 1 },
  { label: '4K', scale: 2 },
];

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project)!;
  const range = useEditor((s) => s.range);
  const jobs = useEditor((s) => s.exports);
  const [scale, setScale] = useState(1);
  const [quality, setQuality] = useState<'normal' | 'alta'>('normal');
  const [onlyRange, setOnlyRange] = useState(false);
  const [name, setName] = useState(project.name);
  const base = ASPECTS[project.aspect];
  const dur = onlyRange && range ? range.end - range.start : projectDuration(project);
  const active = jobs.find((j) => j.status === 'bundling' || j.status === 'rendering');

  async function start() {
    try {
      await api.post(`/api/projects/${project.id}/export`, { scale, quality, name, range: onlyRange && range ? range : undefined });
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', zIndex: 50, display: 'grid', placeItems: 'center' }} onPointerDown={onClose}>
      <div className="panel" style={{ width: 520, padding: 20, gap: 4, overflow: 'visible' }} onPointerDown={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Download size={18} />
          <span className="panel-title" style={{ fontSize: 18 }}>Exportar</span>
          <span style={{ flex: 1 }} />
          <button className="btn ghost icon sm" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="section-label">Nombre del archivo</div>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />

        <div className="section-label">Resolución · {project.aspect}</div>
        <div className="seg">
          {RES.map((r) => (
            <button key={r.label} className={scale === r.scale ? 'on' : ''} onClick={() => setScale(r.scale)}>
              {r.label} <span style={{ opacity: 0.6 }}>{Math.round((base.w * r.scale) / 2) * 2}×{Math.round((base.h * r.scale) / 2) * 2}</span>
            </button>
          ))}
        </div>

        <div className="section-label">Calidad</div>
        <div className="seg">
          <button className={quality === 'normal' ? 'on' : ''} onClick={() => setQuality('normal')}>
            Normal · redes
          </button>
          <button className={quality === 'alta' ? 'on' : ''} onClick={() => setQuality('alta')}>
            Alta · archivo maestro
          </button>
        </div>

        {range && (
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 14, cursor: 'pointer' }}>
            <input type="checkbox" checked={onlyRange} onChange={(e) => setOnlyRange(e.target.checked)} />
            Solo el rango seleccionado ({fmtTime(range.start, project.fps)}–{fmtTime(range.end, project.fps)})
          </label>
        )}

        <div className="dim" style={{ fontSize: 12, marginTop: 14 }}>
          H.264 + AAC · {(dur / project.fps).toFixed(1)} s ·{' '}
          {scale > 1 ? 'en 4K se usan tus archivos originales de cámara (más lento)' : 'se renderiza desde intermedios de edición en 1080p (rápido)'} · se guarda en{' '}
          <span className="mono">Videos\Cadencia</span>.
        </div>

        {jobs.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
            {[...jobs].reverse().slice(0, 3).map((j) => (
              <div key={j.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {j.status === 'done' ? (
                    <CheckCircle2 size={15} color="var(--green)" />
                  ) : j.status === 'error' || j.status === 'cancelled' ? (
                    <CircleSlash size={15} color="var(--coral)" />
                  ) : (
                    <Loader2 size={15} className="spin" />
                  )}
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={j.file}>
                    {j.file.split(/[\\/]/).pop()}
                  </span>
                  {j.status === 'done' && (
                    <button className="btn sm" onClick={() => api.post('/api/reveal', { file: j.file })}>
                      <FolderOpen size={13} /> Mostrar
                    </button>
                  )}
                  {(j.status === 'bundling' || j.status === 'rendering') && (
                    <button className="btn sm" onClick={() => api.post(`/api/projects/${project.id}/export/${j.id}/cancel`)}>
                      Cancelar
                    </button>
                  )}
                </div>
                {(j.status === 'bundling' || j.status === 'rendering') && (
                  <>
                    <div className="progress" style={{ margin: 0 }}>
                      <div style={{ width: `${Math.max(3, j.progress * 100)}%`, background: 'var(--coral)' }} />
                    </div>
                    <span className="dim mono" style={{ fontSize: 11 }}>
                      {j.status === 'rendering' && j.stage === 'Renderizando' ? `Renderizando ${Math.round(j.progress * 100)} %` : j.stage ?? 'Preparando…'}
                    </span>
                  </>
                )}
                {j.status === 'error' && <span style={{ color: 'var(--coral)', fontSize: 12 }}>{j.error}</span>}
                {j.status === 'done' && j.endedAt && <span className="dim" style={{ fontSize: 11 }}>Listo en {Math.round((j.endedAt - j.startedAt) / 1000)} s</span>}
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
          <button className="btn" onClick={onClose}>
            Cerrar
          </button>
          <button className="btn primary" disabled={!!active || !project.clips.length} onClick={start}>
            <Download size={14} /> Exportar
          </button>
        </div>
      </div>
    </div>
  );
}
