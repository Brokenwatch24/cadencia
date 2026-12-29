// Página de cada serie con sus capítulos (se carga al abrirla).
import { useEffect, useState } from 'react';
import { ArrowLeft, Clapperboard, Film, Layers, Loader2, Sparkles, Trash2, Wand2 } from 'lucide-react';
import type { ProjectSummary, Series } from '../../shared/types';
import { api, toast } from '../state';
import { locale, tr } from '../i18n';
import { ASPECT_ICON } from './Home';
import { SeriesDialog } from './SeriesSection';

const err = (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error');
const fmtDur = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.round(s % 60)).padStart(2, '0')}`;

// ---------------- página de la serie ----------------

export function SeriesScreen({ id }: { id: string }) {
  const [data, setData] = useState<{ series: Series; episodes: ProjectSummary[] } | null>(null);
  const [editing, setEditing] = useState(false);
  const [topic, setTopic] = useState('');
  const [notes, setNotes] = useState('');
  const [n, setN] = useState(1);
  const [busy, setBusy] = useState(false);
  const load = () =>
    api
      .get(`/api/series/${id}`)
      .then((d) => {
        setData(d);
        setN((x) => (x === 1 ? d.series.options ?? 1 : x));
      })
      .catch(err);
  useEffect(() => {
    load();
  }, [id]);

  if (!data)
    return (
      <div className="home">
        <div className="home-inner dim">
          <Loader2 className="spin" size={16} />
        </div>
      </div>
    );
  const s = data.series;
  const Icon = ASPECT_ICON[s.aspect];

  async function create() {
    setBusy(true);
    try {
      const r = await api.post(`/api/series/${id}/episodes`, { topic, notes, options: n });
      location.hash = `#/p/${r.id}`;
    } catch (e) {
      err(e);
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(tr(`¿Borrar la serie «${s.name}»? Sus capítulos se quedan como proyectos normales.`))) return;
    await api.del(`/api/series/${id}`).catch(err);
    location.hash = '#/';
  }

  return (
    <div className="home scroll">
      <div className="home-inner">
        <header style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 26 }}>
          <button className="btn ghost sm" onClick={() => (location.hash = '#/')}>
            <ArrowLeft size={14} /> Inicio
          </button>
          <span style={{ flex: 1 }} />
          <button className="btn sm" onClick={() => setEditing(true)}>
            <Layers size={14} /> Ajustes de la serie
          </button>
          <button className="btn ghost icon sm" title="Borrar la serie" onClick={remove}>
            <Trash2 size={14} />
          </button>
        </header>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <span className="chip">
            {s.kind === 'generated' ? <Sparkles size={12} /> : <Film size={12} />} {s.kind === 'generated' ? 'Creada con Claude' : 'Con grabaciones'}
          </span>
          <span className="chip">
            <Icon size={12} /> {s.aspect} · {s.duration} s
          </span>
        </div>
        <h1 className="display" data-no-i18n style={{ font: '800 40px/1.05 var(--display)', margin: '0 0 8px', letterSpacing: '-0.03em' }}>
          {s.name}
        </h1>
        {s.premise && (
          <p className="muted" data-no-i18n style={{ margin: '0 0 22px', fontSize: 14, maxWidth: 760 }}>
            {s.premise}
          </p>
        )}

        <div className="panel" style={{ padding: 18, gap: 6, marginBottom: 30 }}>
          <div className="panel-title" style={{ fontSize: 16 }}>
            <Wand2 size={16} /> Nuevo capítulo
          </div>
          <div className="section-label">¿De qué trata?</div>
          <input
            className="input"
            style={{ height: 40 }}
            value={topic}
            placeholder="Por qué el cielo es azul"
            onChange={(e) => setTopic(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && topic.trim() && !busy && create()}
          />
          <div className="section-label">Notas para Claude (opcional)</div>
          <textarea className="input" style={{ height: 56, padding: 8 }} value={notes} placeholder="Datos que quieres incluir, enlaces, el tono de este capítulo…" onChange={(e) => setNotes(e.target.value)} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 10, flexWrap: 'wrap' }}>
            <span className="dim" style={{ fontSize: 12.5 }}>Opciones para elegir:</span>
            <div className="seg">
              {[1, 2, 3, 4].map((k) => (
                <button key={k} className={n === k ? 'on' : ''} onClick={() => setN(k)}>
                  {k}
                </button>
              ))}
            </div>
            <span className="dim" style={{ fontSize: 11.5, flex: 1, minWidth: 200 }}>
              {s.kind === 'generated'
                ? n > 1
                  ? 'Claude prepara varias versiones del capítulo; las previsualizas y te quedas con una.'
                  : 'Claude crea el capítulo y lo ves aparecer en el editor.'
                : 'Se abre el capítulo para que importes el material; luego Claude lo monta.'}
            </span>
            <button className="btn primary" style={{ height: 40, padding: '0 18px' }} disabled={busy || !topic.trim()} onClick={create}>
              {busy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} {s.kind === 'generated' ? 'Crear con Claude' : 'Crear capítulo'}
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 14 }}>
          <h2 className="display" style={{ font: '700 20px var(--display)', margin: 0 }}>
            Capítulos
          </h2>
          <span className="dim">{data.episodes.length}</span>
        </div>
        {!data.episodes.length && (
          <div className="panel empty" style={{ padding: 34 }}>
            <Clapperboard size={26} style={{ marginBottom: 8 }} />
            <div>Todavía no hay capítulos. Escribe un tema arriba y crea el primero.</div>
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 14 }}>
          {[...data.episodes].reverse().map((p) => (
            <div key={p.id} className="proj-card" role="button" tabIndex={0} onClick={() => (location.hash = `#/p/${p.id}`)}>
              <div className="proj-thumb">
                {p.thumb ? <img src={p.thumb} alt="" /> : <span className="ep-n">{p.series?.n}</span>}
                <span className="chip" style={{ position: 'absolute', top: 8, left: 8, background: 'rgba(12,11,14,.8)' }}>
                  {fmtDur(p.duration)}
                </span>
              </div>
              <div style={{ padding: '10px 12px 12px' }}>
                <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  <span>{`Capítulo ${p.series?.n}`}</span>
                </div>
                <div data-no-i18n className="dim" style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {p.series?.topic}
                </div>
                <div className="dim" style={{ fontSize: 11.5 }}>{new Date(p.updatedAt).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
      {editing && <SeriesDialog series={s} onClose={() => setEditing(false)} onSaved={() => load()} />}
    </div>
  );
}
