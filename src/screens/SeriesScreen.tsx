// Series: lista en el inicio, creación y página de cada serie con sus capítulos.
import { useEffect, useState } from 'react';
import { ArrowLeft, Clapperboard, Film, Layers, Library, Loader2, Plus, Sparkles, Trash2, Wand2 } from 'lucide-react';
import type { Aspect, ProjectSummary, Series, SeriesSummary } from '../../shared/types';
import type { EditStyle } from '../../shared/styles';
import { api, toast } from '../state';
import { locale, tr } from '../i18n';
import { ASPECT_ICON } from './Home';

const err = (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error');
const fmtDur = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.round(s % 60)).padStart(2, '0')}`;

// ---------------- en el inicio ----------------

export function SeriesSection() {
  const [list, setList] = useState<SeriesSummary[] | null>(null);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    api.get<SeriesSummary[]>('/api/series').then(setList).catch(err);
  }, []);
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 6 }}>
        <h2 className="display" style={{ font: '700 20px var(--display)', margin: 0 }}>
          Series
        </h2>
        <span className="dim">{list?.length ?? 0} series</span>
      </div>
      <p className="dim" style={{ margin: '0 0 14px', fontSize: 13 }}>
        Un formato fijo (estilo, guía y tipo de video) del que Claude saca capítulos nuevos con solo decirle el tema.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 14, marginBottom: 36 }}>
        {list?.map((s) => (
          <div key={s.id} className="proj-card" role="button" tabIndex={0} onClick={() => (location.hash = `#/s/${s.id}`)}>
            <div className="proj-thumb series-thumb">
              {s.thumb ? <img src={s.thumb} alt="" /> : <Library size={24} color="var(--violet)" />}
              <span className="chip" style={{ position: 'absolute', top: 8, left: 8, background: 'rgba(12,11,14,.8)' }}>
                {s.kind === 'generated' ? <Sparkles size={12} /> : <Film size={12} />} {s.kind === 'generated' ? 'Creada con Claude' : 'Con grabaciones'}
              </span>
            </div>
            <div style={{ padding: '10px 12px 12px' }}>
              <div data-no-i18n style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {s.name}
              </div>
              <div className="dim" style={{ fontSize: 12 }}>
                {s.episodes === 1 ? '1 capítulo' : `${s.episodes} capítulos`} · {s.aspect}
              </div>
            </div>
          </div>
        ))}
        <button className="proj-card new-series" onClick={() => setCreating(true)}>
          <Plus size={22} />
          <span>Nueva serie</span>
        </button>
      </div>
      {creating && <SeriesDialog onClose={() => setCreating(false)} onSaved={(s) => (location.hash = `#/s/${s.id}`)} />}
    </>
  );
}

// ---------------- crear / editar ----------------

const GUIDE_EXAMPLE =
  'Ej.: Tono cercano y con humor. Empieza con una pregunta en pantalla (2 s), luego 3 datos con infografías y termina con «Sígueme para más». Colores: morado y coral. Siempre subtítulos.';

function SeriesDialog({ series, onClose, onSaved }: { series?: Series; onClose: () => void; onSaved: (s: Series) => void }) {
  const [f, setF] = useState<Partial<Series>>(series ?? { name: '', premise: '', guide: '', kind: 'generated', aspect: '9:16', duration: 30, options: 1 });
  const [styles, setStyles] = useState<EditStyle[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.get<EditStyle[]>('/api/styles').then(setStyles).catch(() => undefined);
  }, []);
  const up = (patch: Partial<Series>) => setF((x) => ({ ...x, ...patch }));
  async function save() {
    setBusy(true);
    try {
      const s = series ? await api.put(`/api/series/${series.id}`, { ...f, styleId: f.styleId ?? '' }) : await api.post('/api/series', f);
      onSaved(s);
      onClose();
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-back" onPointerDown={onClose}>
      <div className="panel" style={{ width: 'min(620px, 94vw)', padding: 20, gap: 4, maxHeight: '92vh', overflow: 'auto' }} onPointerDown={(e) => e.stopPropagation()}>
        <div className="panel-title" style={{ fontSize: 18, marginBottom: 6 }}>
          {series ? 'Ajustes de la serie' : 'Nueva serie'}
        </div>
        <div className="section-label">Nombre</div>
        <input className="input" style={{ height: 36 }} value={f.name ?? ''} placeholder="Ciencia en 30 segundos" onChange={(e) => up({ name: e.target.value })} autoFocus />

        <div className="section-label">Tipo de video</div>
        <div className="kind-pick">
          <button className={f.kind === 'generated' ? 'on' : ''} onClick={() => up({ kind: 'generated' })}>
            <Sparkles size={16} />
            <b>Creado con Claude</b>
            <span>Sin grabar nada: fondos animados, textos, infografías, voz y música generadas.</span>
          </button>
          <button className={f.kind === 'footage' ? 'on' : ''} onClick={() => up({ kind: 'footage' })}>
            <Film size={16} />
            <b>Con tus grabaciones</b>
            <span>Importas el material de cada capítulo y Claude lo monta con títulos e infografías.</span>
          </button>
        </div>

        <div className="section-label">¿De qué trata la serie?</div>
        <textarea className="input" style={{ height: 64, padding: 8 }} value={f.premise ?? ''} placeholder="Datos curiosos de ciencia explicados para todo el mundo." onChange={(e) => up({ premise: e.target.value })} />

        <div className="section-label">Guía de la serie</div>
        <textarea className="input" style={{ height: 88, padding: 8 }} value={f.guide ?? ''} placeholder={GUIDE_EXAMPLE} onChange={(e) => up({ guide: e.target.value })} />
        <div className="dim" style={{ fontSize: 11.5 }}>
          Tono, estructura y lo que se repite en cada capítulo. Claude la sigue siempre, junto con la estructura del capítulo anterior.
        </div>

        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          <div>
            <div className="section-label">Formato</div>
            <div className="seg">
              {(['9:16', '16:9', '1:1', '4:5'] as Aspect[]).map((a) => {
                const Icon = ASPECT_ICON[a];
                return (
                  <button key={a} className={f.aspect === a ? 'on' : ''} onClick={() => up({ aspect: a })}>
                    <Icon size={13} /> {a}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <div className="section-label">Duración</div>
            <div className="seg">
              {[15, 30, 60, 90].map((d) => (
                <button key={d} className={f.duration === d ? 'on' : ''} onClick={() => up({ duration: d })}>
                  {d} s
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="section-label">Estilo gráfico</div>
        <select className="input" style={{ height: 34 }} value={f.styleId ?? ''} onChange={(e) => up({ styleId: e.target.value || undefined })}>
          <option value="">Sin estilo fijo (Claude elige y lo repite)</option>
          {styles.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" disabled={busy || !f.name?.trim()} onClick={save}>
            {busy ? <Loader2 size={14} className="spin" /> : series ? null : <Plus size={14} />} {series ? 'Guardar' : 'Crear serie'}
          </button>
        </div>
      </div>
    </div>
  );
}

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
