// Panel de estilos: biblioteca local (incluidos + propios), aplicar por partes, editar con Claude,
// crear un estilo desde el proyecto e importar/exportar archivos .estilo.
import { useEffect, useRef, useState } from 'react';
import { Bot, BookmarkPlus, Captions, Check, Download, ExternalLink, FolderOpen, Globe, Loader2, Palette, Plus, RefreshCw, Share2, Sparkles, Trash2, Type, Upload, Users, Wand2, X, ZoomIn, ArrowRightLeft } from 'lucide-react';
import { PART_LABEL, styleParts, type EditStyle, type StylePart } from '../../shared/styles';
import { fontStack } from '../remotion/fonts';
import { colorFilter } from '../remotion/Main';
import { api, toast, useEditor } from '../state';

const PART_ICON: Record<StylePart, typeof Type> = { text: Type, captions: Captions, color: Palette, transitions: ArrowRightLeft, zoom: ZoomIn };

export function StylesPanel() {
  const project = useEditor((s) => s.project)!;
  const [styles, setStyles] = useState<EditStyle[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const load = () => api.get('/api/styles').then(setStyles).catch(() => setStyles([]));
  const [online, setOnline] = useState<{ count: number; repo: string; error?: string } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const refreshOnline = (force = false) => {
    setSyncing(true);
    return api
      .get(`/api/community/online${force ? '?force=1' : ''}`)
      .then((r) => (setOnline(r), load()))
      .catch(() => undefined)
      .finally(() => setSyncing(false));
  };
  useEffect(() => {
    void load();
    void refreshOnline();
  }, []);

  const active = styles?.find((s) => s.id === project.styleId);
  const thumb = project.media.find((m) => m.thumbs && m.kind === 'video');
  // tira de miniaturas a su tamaño real (96 px de alto): nítida y muestra varios momentos
  const thumbUrls = thumb?.thumbs
    ? Array.from({ length: thumb.height > thumb.width ? 4 : 2 }, (_, i) => {
        const n = Math.max(1, Math.round(((i + 0.5) / (thumb.height > thumb.width ? 4 : 2)) * thumb.thumbs!.count));
        return `${thumb.thumbs!.url}/${String(n).padStart(3, '0')}.jpg`;
      })
    : undefined;

  async function importFile(f: File) {
    try {
      const raw = JSON.parse(await f.text());
      const st = await api.post('/api/styles', raw);
      toast(`Estilo «${st.name}» importado`);
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo importar', 'error');
    }
  }

  return (
    <>
      <div className="panel-head">
        <Palette size={16} />
        <span className="panel-title">Estilos</span>
        <span style={{ flex: 1 }} />
        <button className="btn sm ghost" title="Importar un archivo .estilo" onClick={() => file.current?.click()}>
          <Upload size={13} />
        </button>
        <button className="btn sm" title="Guardar el aspecto de este proyecto como estilo" onClick={() => setCreating(!creating)}>
          <Plus size={13} /> Crear
        </button>
        <input ref={file} type="file" accept=".estilo,application/json" hidden onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
      </div>

      <div className="panel-body scroll" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {creating && <CreateStyle onDone={(st) => (setCreating(false), st && load())} />}

        {active && (
          <div className="dim" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Check size={13} color="var(--green)" /> Estilo activo: <b style={{ color: 'var(--text)' }}>{active.name}</b>
            <span className="dim">· Claude lo sigue</span>
          </div>
        )}

        {styles === null && <div className="empty">Cargando estilos…</div>}
        <Community onChanged={load} />
        {(['own', 'community', 'online', 'builtin'] as const).map((src) => {
          const list = styles?.filter((x) => (x.source ?? (x.builtIn ? 'builtin' : 'own')) === src) ?? [];
          if (!list.length && src !== 'online') return null;
          return (
            <div key={src} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="section-label" style={{ margin: '6px 0 0', justifyContent: 'space-between' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {src === 'online' && <Globe size={12} />}
                  {src === 'own' ? 'Mis estilos' : src === 'community' ? 'Carpeta compartida' : src === 'online' ? 'Comunidad en línea' : 'Incluidos'}
                </span>
                {src === 'online' && (
                  <span style={{ display: 'flex', gap: 2 }}>
                    <button className="btn sm ghost icon" title="Buscar estilos nuevos" disabled={syncing} onClick={() => refreshOnline(true)}>
                      {syncing ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />}
                    </button>
                    {online && (
                      <a className="btn sm ghost icon" title={`Ver la biblioteca en github.com/${online.repo}`} href={`https://github.com/${online.repo}/tree/main/comunidad/estilos`} target="_blank" rel="noreferrer">
                        <ExternalLink size={12} />
                      </a>
                    )}
                  </span>
                )}
              </div>
              {src === 'online' && !list.length && (
                <div className="dim" style={{ fontSize: 11.5, lineHeight: 1.45 }}>
                  {syncing ? 'Buscando estilos de la comunidad…' : online?.error ? online.error : 'Todavía no hay estilos publicados. ¡Sé el primero! Publica uno tuyo con el botón del globo.'}
                </div>
              )}
              {list.map((st) => (
                <StyleCard
                  key={st.id}
                  st={st}
                  thumbs={thumbUrls}
                  active={st.id === project.styleId}
                  open={open === st.id}
                  onToggle={() => setOpen(open === st.id ? null : st.id)}
                  onDeleted={load}
                />
              ))}
            </div>
          );
        })}
        <div className="dim" style={{ fontSize: 11.5, padding: '4px 2px 10px' }}>
          Los estilos son archivos <span className="mono">.estilo</span>: puedes exportarlos, compartirlos por una carpeta o publicarlos en la comunidad en línea.
          Nunca incluyen tus videos ni tus llaves.
        </div>
      </div>
    </>
  );
}

function StyleCard({ st, thumbs, active, open, onToggle, onDeleted }: { st: EditStyle; thumbs?: string[]; active: boolean; open: boolean; onToggle: () => void; onDeleted: () => void }) {
  const project = useEditor((s) => s.project)!;
  const parts = styleParts(st);
  const [chosen, setChosen] = useState<StylePart[]>(parts);
  const [busy, setBusy] = useState(false);
  const title = st.text?.title;

  async function applyParts() {
    setBusy(true);
    try {
      const r = await api.post(`/api/projects/${project.id}/style/apply`, { styleId: st.id, parts: chosen });
      toast(r.warning ?? `Estilo «${st.name}» aplicado`, r.warning ? 'error' : 'info');
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function withClaude() {
    try {
      await api.post(`/api/projects/${project.id}/style/apply`, { styleId: st.id, parts: [] as StylePart[] }).catch(() => undefined);
      await api.post(`/api/projects/${project.id}/claude`, {
        text: `Edita el video con el estilo «${st.name}»: sigue su receta (ritmo, cortes, títulos) y aplica sus partes (apply_style con id ${st.id}).`,
      });
      toast('Claude está editando con el estilo');
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    }
  }

  return (
    <div className={`style-card ${active ? 'active' : ''}`}>
      <div className="style-preview" onClick={onToggle}>
        {thumbs ? (
          <div className="strip" style={{ filter: st.color ? colorFilter({ color: st.color }, 0) : undefined }}>
            {thumbs.map((u) => (
              <img key={u} src={u} />
            ))}
          </div>
        ) : (
          <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(135deg, #2b2733, ${st.accent}55)` }} />
        )}
        <div
          className="style-sample"
          style={{
            fontFamily: fontStack(title?.font),
            fontWeight: title?.weight ?? 800,
            fontStyle: title?.italic ? 'italic' : undefined,
            textTransform: title?.uppercase ? 'uppercase' : undefined,
            color: title?.color ?? '#fff',
            WebkitTextStroke: title?.strokeWidth ? `${Math.min(3, title.strokeWidth / 2)}px ${title.strokeColor ?? '#000'}` : undefined,
            paintOrder: 'stroke fill',
            letterSpacing: `${title?.letterSpacing ?? 0}em`,
          }}
        >
          Tu <span style={{ color: title?.highlightColor ?? st.accent }}>título</span>
        </div>
        <div className="style-parts">
          {parts.map((p) => {
            const Icon = PART_ICON[p];
            return <Icon key={p} size={11} />;
          })}
        </div>
      </div>
      <div style={{ padding: '8px 10px 10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className="dot" style={{ background: st.accent }} />
          <b style={{ fontSize: 13.5 }}>{st.name}</b>
          {active && <span className="chip coral" style={{ height: 18, fontSize: 10 }}>activo</span>}
          <span style={{ flex: 1 }} />
          <span className="dim" style={{ fontSize: 11 }}>{st.source === 'builtin' || st.builtIn ? 'incluido' : st.source === 'community' || st.source === 'online' ? st.author ? `por ${st.author}` : 'de la comunidad' : 'tuyo'}</span>
        </div>
        {st.description && <div className="dim" style={{ fontSize: 12, marginTop: 4, lineHeight: 1.4 }}>{st.description}</div>}

        {!open ? (
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            <button className="btn sm" onClick={onToggle}>
              <Wand2 size={12} /> Aplicar
            </button>
            <button className="btn sm violet" onClick={withClaude} title="Claude edita el video siguiendo la receta del estilo">
              <Sparkles size={12} /> Con Claude
            </button>
          </div>
        ) : (
          <div style={{ marginTop: 8 }}>
            {parts.map((p) => {
              const Icon = PART_ICON[p];
              return (
                <label key={p} className="style-part-row">
                  <input type="checkbox" checked={chosen.includes(p)} onChange={(e) => setChosen(e.target.checked ? [...chosen, p] : chosen.filter((x) => x !== p))} />
                  <Icon size={13} className="dim" /> {PART_LABEL[p]}
                </label>
              );
            })}
            {st.recipe && (
              <div className="style-recipe">
                <Bot size={12} style={{ flexShrink: 0, marginTop: 2 }} color="var(--violet)" />
                <span>{st.recipe}</span>
              </div>
            )}
            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              <button className="btn sm primary" disabled={busy || !chosen.length} onClick={applyParts}>
                <Check size={12} /> Aplicar {chosen.length < parts.length ? `${chosen.length} de ${parts.length}` : 'todo'}
              </button>
              <button className="btn sm violet" onClick={withClaude}>
                <Sparkles size={12} /> Con Claude
              </button>
              <span style={{ flex: 1 }} />
              <a className="btn sm ghost icon" href={`/api/styles/${st.id}/download`} title="Exportar .estilo">
                <Download size={13} />
              </a>
              {st.source === 'own' && (
                <button
                  className="btn sm ghost icon"
                  title="Publicar en la carpeta compartida"
                  onClick={() =>
                    api
                      .post(`/api/styles/${st.id}/publish`)
                      .then(() => (toast(`«${st.name}» publicado en la comunidad`), onDeleted()))
                      .catch((e) => toast(e instanceof Error ? e.message : String(e), 'error'))
                  }
                >
                  <Share2 size={13} />
                </button>
              )}
              {st.source === 'own' && (
                <button
                  className="btn sm ghost icon"
                  title="Publicar en la comunidad en línea (GitHub)"
                  onClick={async () => {
                    try {
                      const r = await api.post(`/api/styles/${st.id}/publish-online`);
                      if (r.needsPaste) await navigator.clipboard.writeText(r.content).catch(() => undefined);
                      window.open(r.url, '_blank');
                      toast(
                        r.needsPaste
                          ? 'Se abrió GitHub: pega el estilo (ya está copiado) y pulsa «Propose changes»'
                          : 'Se abrió GitHub con tu estilo listo: pulsa «Commit changes» / «Propose changes». Al aprobarse, lo verá todo el mundo.',
                      );
                    } catch (e) {
                      toast(e instanceof Error ? e.message : String(e), 'error');
                    }
                  }}
                >
                  <Globe size={13} />
                </button>
              )}
              {st.source === 'online' && st.onlineUrl && (
                <a className="btn sm ghost icon" title="Ver en GitHub" href={st.onlineUrl} target="_blank" rel="noreferrer">
                  <ExternalLink size={13} />
                </a>
              )}
              {(st.source === 'community' || st.source === 'online') && (
                <button
                  className="btn sm ghost icon"
                  title="Guardar una copia en mis estilos"
                  onClick={() =>
                    api
                      .post(`/api/styles/${st.id}/adopt`)
                      .then(() => (toast(`«${st.name}» guardado en tus estilos`), onDeleted()))
                      .catch((e) => toast(e instanceof Error ? e.message : String(e), 'error'))
                  }
                >
                  <BookmarkPlus size={13} />
                </button>
              )}
              {st.source === 'own' && (
                <button
                  className="btn sm ghost icon"
                  title="Borrar estilo"
                  onClick={async () => {
                    await api.del(`/api/styles/${st.id}`);
                    toast(`Estilo «${st.name}» borrado`);
                    onDeleted();
                  }}
                >
                  <Trash2 size={13} />
                </button>
              )}
              <button className="btn sm ghost icon" onClick={onToggle} title="Cerrar">
                <X size={13} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function CreateStyle({ onDone }: { onDone: (st?: EditStyle) => void }) {
  const project = useEditor((s) => s.project)!;
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [recipe, setRecipe] = useState('');
  const texts = project.clips.filter((c) => c.kind === 'text').length;
  const colored = project.clips.some((c) => c.kind !== 'text' && Object.values(c.color).some((v) => v !== 0));
  const trans = project.clips.some((c) => c.transitionIn);

  async function save() {
    try {
      const st = await api.post(`/api/projects/${project.id}/style/save`, { name, description, recipe });
      toast(`Estilo «${st.name}» guardado`);
      onDone(st);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    }
  }

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <b style={{ fontSize: 13 }}>Nuevo estilo desde este proyecto</b>
      <div className="dim" style={{ fontSize: 11.5, lineHeight: 1.45 }}>
        Toma la tipografía de tus textos ({texts}), {colored ? 'el color de tus clips' : 'sin color (no has ajustado ninguno)'}
        {trans ? ' y tus transiciones' : ''}.
      </div>
      <input className="input" placeholder="Nombre, ej.: Mi marca" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      <input className="input" placeholder="Descripción corta (opcional)" value={description} onChange={(e) => setDescription(e.target.value)} />
      <textarea
        className="input"
        placeholder="Receta para Claude (opcional): ritmo, qué cortar, cuándo poner textos… ej.: cortes rápidos, sin silencios, un título al inicio."
        value={recipe}
        onChange={(e) => setRecipe(e.target.value)}
        style={{ height: 70, padding: 8, resize: 'vertical' }}
      />
      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
        <button className="btn sm" onClick={() => onDone()}>
          Cancelar
        </button>
        <button className="btn sm primary" disabled={!name.trim()} onClick={save}>
          <Check size={12} /> Guardar estilo
        </button>
      </div>
    </div>
  );
}

/** Carpeta compartida de la comunidad (Drive, Dropbox, una carpeta de red…). */
function Community({ onChanged }: { onChanged: () => void }) {
  const [settings, setSettings] = useState<{ communityDir?: string; author?: string; communityRepo?: string; repo?: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const [dir, setDir] = useState('');
  const [author, setAuthor] = useState('');
  const [repo, setRepo] = useState('');
  useEffect(() => {
    api
      .get('/api/settings')
      .then((s) => (setSettings(s), setDir(s.communityDir ?? ''), setAuthor(s.author ?? ''), setRepo(s.communityRepo ?? '')))
      .catch(() => setSettings({}));
  }, []);
  if (!settings) return null;

  async function save() {
    try {
      const s = await api.put('/api/settings', { communityDir: dir.trim() || null, author: author.trim(), communityRepo: repo.trim() || null });
      setSettings(s);
      setEditing(false);
      toast('Ajustes de la comunidad guardados');
      onChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    }
  }

  if (!editing && settings.communityDir)
    return (
      <div className="dim" style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 6 }}>
        <Users size={12} />
        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={settings.communityDir}>
          Carpeta: {settings.communityDir}
        </span>
        <button className="btn sm ghost" style={{ height: 22 }} onClick={() => setEditing(true)}>
          Cambiar
        </button>
      </div>
    );
  if (!editing)
    return (
      <button className="btn sm ghost" style={{ justifyContent: 'flex-start' }} onClick={() => setEditing(true)}>
        <Users size={13} /> Tu nombre de autor y carpeta compartida
      </button>
    );
  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <b style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
        <FolderOpen size={14} /> Comunidad
      </b>
      <input className="input" placeholder="Tu nombre como autor" value={author} onChange={(e) => setAuthor(e.target.value)} />
      <div className="dim" style={{ fontSize: 11.5, lineHeight: 1.45 }}>
        Carpeta compartida (opcional): Google Drive, Dropbox, OneDrive o de red, para compartir estilos solo con tu equipo. Nunca se publica nada de tus llaves ni
        de tus videos.
      </div>
      <input className="input mono" placeholder="G:\Mi unidad\Cadencia estilos" value={dir} onChange={(e) => setDir(e.target.value)} />
      <div className="dim" style={{ fontSize: 11.5, lineHeight: 1.45 }}>
        Biblioteca en línea: por defecto la oficial. Cambia el repositorio solo si usas uno propio.
      </div>
      <input className="input mono" placeholder={settings.repo ?? 'usuario/repositorio'} value={repo} onChange={(e) => setRepo(e.target.value)} />
      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
        <button className="btn sm" onClick={() => setEditing(false)}>
          Cancelar
        </button>
        <button className="btn sm primary" onClick={save}>
          <Check size={12} /> Guardar
        </button>
      </div>
    </div>
  );
}
