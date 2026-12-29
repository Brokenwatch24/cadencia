import { useEffect, useState } from 'react';
import { Clapperboard, Plus, RectangleHorizontal, RectangleVertical, Sparkles, Square, Trash2, AudioLines } from 'lucide-react';
import type { Aspect, ProjectSummary } from '../../shared/types';
import { api, toast } from '../state';
import { locale, tr } from '../i18n';
import { LangPicker } from '../ui/LangPicker';
import { SeriesSection } from './SeriesSection';

export const ASPECT_ICON: Record<Aspect, typeof Square> = {
  '9:16': RectangleVertical,
  '16:9': RectangleHorizontal,
  '1:1': Square,
  '4:5': RectangleVertical,
};

export function Home() {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [status, setStatus] = useState<{ claude: string | null; whisper: boolean } | null>(null);
  const [name, setName] = useState('');
  const [aspect, setAspect] = useState<Aspect>('9:16');

  const load = () => api.get<ProjectSummary[]>('/api/projects').then(setProjects).catch((e) => toast(e.message, 'error'));
  useEffect(() => {
    load();
    api.get('/api/status').then(setStatus).catch(() => setStatus({ claude: null, whisper: false }));
  }, []);

  async function create() {
    const p = await api.post('/api/projects', { name: name.trim() || 'Proyecto sin nombre', aspect });
    location.hash = `#/p/${p.id}`;
  }

  async function remove(p: ProjectSummary) {
    if (!confirmDelete(p.name)) return;
    await api.del(`/api/projects/${p.id}`);
    load();
  }

  return (
    <div className="home scroll">
      <div className="home-inner">
        <header style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 34 }}>
          <span className="logo">cadencia</span>
          <span style={{ flex: 1 }} />
          <span className="status-pill">
            <span className={`dot ${status?.claude ? '' : 'off'}`} />
            {status ? (status.claude ? `Claude Code ${status.claude}` : 'Claude Code no encontrado') : 'Comprobando…'}
          </span>
          <span className="status-pill" title="Transcripción local con faster-whisper">
            <AudioLines size={14} />
            {status?.whisper ? 'Transcripción lista' : 'Sin transcripción local'}
          </span>
          <LangPicker />
        </header>

        <h1 className="display" style={{ font: '800 44px/1 var(--display)', margin: '0 0 8px', letterSpacing: '-0.035em' }}>
          ¿Qué editamos hoy?
        </h1>
        <p className="muted" style={{ margin: '0 0 22px', fontSize: 14 }}>
          Todo corre en tu equipo. Claude edita contigo usando tu suscripción de Claude Code.
        </p>

        <div className="panel" style={{ padding: 18, flexDirection: 'row', gap: 14, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 36 }}>
          <div style={{ flex: '1 1 320px' }}>
            <div className="section-label" style={{ marginTop: 0 }}>Nombre del proyecto</div>
            <input
              className="input"
              placeholder="Mi video — …"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && create()}
              style={{ height: 40 }}
            />
          </div>
          <div>
            <div className="section-label" style={{ marginTop: 0 }}>Formato</div>
            <div className="seg" style={{ height: 40, alignItems: 'center' }}>
              {(['9:16', '16:9', '1:1', '4:5'] as Aspect[]).map((a) => {
                const Icon = ASPECT_ICON[a];
                return (
                  <button key={a} className={aspect === a ? 'on' : ''} onClick={() => setAspect(a)} style={{ height: 32 }}>
                    <Icon size={14} /> {a}
                  </button>
                );
              })}
            </div>
          </div>
          <button className="btn primary" style={{ height: 40, padding: '0 18px' }} onClick={create}>
            <Plus size={16} /> Crear proyecto
          </button>
        </div>

        <SeriesSection />

        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 14 }}>
          <h2 className="display" style={{ font: '700 20px var(--display)', margin: 0 }}>Continuar</h2>
          <span className="dim">{projects?.length ?? 0} proyectos</span>
        </div>

        {projects && projects.length === 0 && (
          <div className="panel empty" style={{ padding: 40 }}>
            <Clapperboard size={28} style={{ marginBottom: 8 }} />
            <div>Todavía no hay proyectos. Crea uno arriba y arrastra tus clips.</div>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 14 }}>
          {projects?.map((p) => {
            const Icon = ASPECT_ICON[p.aspect];
            return (
              <div key={p.id} className="proj-card" role="button" tabIndex={0} onClick={() => (location.hash = `#/p/${p.id}`)}>
                <div className="proj-thumb">
                  {p.thumb ? <img src={p.thumb} alt="" /> : <Sparkles size={22} color="var(--faint)" />}
                  <span className="chip" style={{ position: 'absolute', top: 8, left: 8, background: 'rgba(12,11,14,.8)' }}>
                    <Icon size={12} /> {p.aspect} · {fmtDur(p.duration)}
                  </span>
                </div>
                <div style={{ padding: '10px 12px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div data-no-i18n style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div>
                    <div className="dim" style={{ fontSize: 12 }}>
                      {p.clips} clips · {new Date(p.updatedAt).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}
                    </div>
                  </div>
                  <button
                    className="btn ghost icon sm"
                    title="Borrar proyecto"
                    onClick={(e) => {
                      e.stopPropagation();
                      remove(p);
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function confirmDelete(name: string) {
  // confirmación nativa: borrar un proyecto no se puede deshacer (los archivos originales no se tocan)
  return window.confirm(tr(`¿Borrar «${name}»? Se eliminan el proyecto y sus proxies. Tus archivos originales no se tocan.`));
}

export function fmtDur(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
