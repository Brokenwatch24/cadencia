import { lazy, Suspense, useState } from 'react';
import { Download, Library, Redo2, Undo2 } from 'lucide-react';
import type { Aspect } from '../../shared/types';
import { ASPECT_ICON } from '../screens/Home';
import { apply, redo, undo, useEditor } from '../state';
import { LangPicker } from '../ui/LangPicker';

// el diálogo de exportar se carga al pulsar Exportar
const ExportDialog = lazy(() => import('./ExportDialog').then((m) => ({ default: m.ExportDialog })));

export function TopBar() {
  const project = useEditor((s) => s.project)!;
  const history = useEditor((s) => s.history);
  const status = useEditor((s) => s.status);
  const running = useEditor((s) => s.claude?.runs.at(-1)?.status === 'running');
  const [editing, setEditing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const rendering = useEditor((s) => s.exports.find((j) => j.status === 'bundling' || j.status === 'rendering'));
  const canUndo = !!history && history.index > 0;
  const canRedo = !!history && history.index < history.entries.length - 1;

  return (
    <div className="area-top topbar">
      <span className="logo" onClick={() => (location.hash = '#/')} title="Volver al inicio">
        cadencia
      </span>
      {editing ? (
        <input
          className="input"
          autoFocus
          defaultValue={project.name}
          style={{ width: 300, height: 30 }}
          onBlur={(e) => {
            setEditing(false);
            const v = e.target.value.trim();
            if (v && v !== project.name) apply({ op: 'rename', name: v });
          }}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && (e.target as HTMLInputElement).blur()}
        />
      ) : (
        <>
        {project.series && (
          <button className="btn ghost sm" title="Volver a la serie" onClick={() => (location.hash = `#/s/${project.series!.id}`)}>
            <Library size={13} /> <span>{`Capítulo ${project.series.n}`}</span>
          </button>
        )}
        <span className="project-name" data-no-i18n onDoubleClick={() => setEditing(true)} title="Doble clic para renombrar">
          {project.name}
        </span>
        </>
      )}

      <div className="seg" style={{ marginLeft: 6 }}>
        {(['16:9', '9:16', '1:1', '4:5'] as Aspect[]).map((a) => {
          const Icon = ASPECT_ICON[a];
          return (
            <button key={a} className={project.aspect === a ? 'on' : ''} onClick={() => project.aspect !== a && apply({ op: 'setAspect', aspect: a })} title={`Formato ${a}`}>
              <Icon size={13} /> {a}
            </button>
          );
        })}
      </div>

      <div style={{ display: 'flex', gap: 2 }}>
        <button className="btn ghost icon" disabled={!canUndo} onClick={() => undo()} title="Deshacer (Ctrl+Z)">
          <Undo2 size={16} />
        </button>
        <button className="btn ghost icon" disabled={!canRedo} onClick={() => redo()} title="Rehacer (Ctrl+Shift+Z)">
          <Redo2 size={16} />
        </button>
      </div>

      <span style={{ flex: 1 }} />

      <span className="status-pill" title="Claude Code se usa en modo sin interfaz con tu sesión">
        <span className={`dot ${status?.claude ? '' : 'off'}`} style={running ? { background: 'var(--violet)' } : undefined} />
        {status?.claude ? (running ? 'Claude trabajando…' : `Claude Code conectado · ${status.claude}`) : 'Claude Code no encontrado'}
      </span>
      <LangPicker compact />
      <button className="btn primary" onClick={() => setExporting(true)}>
        <Download size={15} /> {rendering ? `Exportando ${Math.round(rendering.progress * 100)} %` : 'Exportar'}
      </button>
      {exporting && (
        <Suspense fallback={null}>
          <ExportDialog onClose={() => setExporting(false)} />
        </Suspense>
      )}
    </div>
  );
}
