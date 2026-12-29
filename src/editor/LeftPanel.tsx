import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AudioLines,
  Captions,
  Check,
  FolderOpen,
  Image as ImageIcon,
  LayoutTemplate,
  Loader2,
  Music,
  Palette,
  Scissors,
  ScrollText,
  Smile,
  Sparkles,
  Type,
  Video,
  WandSparkles,
  Hash,
  ChartBar,
  ListOrdered,
  Gauge,
  Quote,
  IdCard,
  Columns2,
  Layers,
} from 'lucide-react';
import { fmtTime } from '../../shared/ops';
import { timelineWords, toLines } from '../../shared/transcript';
import type { GraphicKind, MediaItem, TextProps } from '../../shared/types';
import { api, apply, get, seek, set, toast, useEditor } from '../state';
import { STICKER_GROUPS, STICKER_LOOPS, STICKER_TEXT, TEMPLATES } from '../../shared/templates';
import { locale, tr } from '../i18n';
import { GRAPHIC_PRESETS } from '../../shared/graphics';
import { fontStack } from '../remotion/fonts';

// paneles que no se ven al abrir el editor: se cargan la primera vez que se abren
const StylesPanel = lazy(() => import('./StylesPanel').then((m) => ({ default: m.StylesPanel })));
const AudioPanel = lazy(() => import('./AudioPanel').then((m) => ({ default: m.AudioPanel })));
const GeneratePanel = lazy(() => import('./GeneratePanel').then((m) => ({ default: m.GeneratePanel })));
const EffectsPanel = lazy(() => import('./EffectsPanel').then((m) => ({ default: m.EffectsPanel })));
const ColorPanel = lazy(() => import('./ColorPanel').then((m) => ({ default: m.ColorPanel })));
const MotionPanel = lazy(() => import('./MotionPanel').then((m) => ({ default: m.MotionPanel })));

/** Los textos de ejemplo (plantillas, títulos) se insertan en el idioma de la interfaz. */
const localText = (t: Partial<TextProps>): Partial<TextProps> => ({
  ...t,
  ...(t.content ? { content: tr(t.content) } : {}),
  ...(t.highlight ? { highlight: t.highlight.map((w) => tr(w)) } : {}),
});


export function LeftPanel() {
  const tab = useEditor((s) => s.leftTab);
  return (
    <aside className="area-left panel">
      {tab === 'media' && <MediaPanel />}
      {tab === 'transcript' && <TranscriptPanel />}
      {tab === 'text' && <TextPanel />}
      {tab === 'history' && <HistoryPanel />}
      <Suspense
        fallback={
          <div className="empty">
            <Loader2 className="spin" size={16} />
          </div>
        }
      >
        {tab === 'generate' && <GeneratePanel />}
        {tab === 'styles' && <StylesPanel />}
        {tab === 'audio' && <AudioPanel />}
        {tab === 'effects' && <EffectsPanel />}
        {tab === 'color' && <ColorPanel />}
        {tab === 'motion' && <MotionPanel />}
      </Suspense>
    </aside>
  );
}

function Soon({ Icon, title, items, note }: { Icon: typeof Sparkles; title: string; items: string[]; note?: string }) {
  return (
    <>
      <div className="panel-head">
        <Icon size={16} />
        <span className="panel-title">{title}</span>
        <span className="chip" style={{ marginLeft: 'auto' }}>Próxima etapa</span>
      </div>
      <div className="panel-body scroll">
        {items.map((i) => (
          <div key={i} className="step" style={{ padding: '6px 0' }}>
            <span className="dot" style={{ background: 'var(--line-2)' }} /> {i}
          </div>
        ))}
        {note && <p className="dim" style={{ fontSize: 12 }}>{note}</p>}
      </div>
    </>
  );
}

// ---------------- Medios ----------------

const KIND_ICON = { video: Video, audio: Music, image: ImageIcon };

function MediaPanel() {
  const media = useEditor((s) => s.project!.media);
  const pid = useEditor((s) => s.project!.id);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);

  async function pick() {
    setBusy(true);
    try {
      await api.post(`/api/projects/${pid}/pick`);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function upload(files: FileList) {
    for (const f of Array.from(files)) {
      toast(`Copiando ${f.name} al proyecto…`);
      const r = await fetch(`/api/projects/${pid}/upload?name=${encodeURIComponent(f.name)}`, { method: 'PUT', body: f });
      if (!r.ok) toast((await r.json().catch(() => ({}))).error ?? 'No se pudo subir', 'error');
    }
  }

  return (
    <>
      <div className="panel-head">
        <span className="panel-title">Medios</span>
        <span className="dim" style={{ fontSize: 12 }}>{media.filter((m) => !m.derivedFrom).length}</span>
        <button className="btn sm" style={{ marginLeft: 'auto' }} onClick={pick} disabled={busy}>
          {busy ? <Loader2 size={13} className="spin" /> : <FolderOpen size={13} />} Importar
        </button>
      </div>
      <div
        className="panel-body scroll"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setOver(true);
          }
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (e.dataTransfer.files.length) upload(e.dataTransfer.files);
        }}
      >
        {media.length === 0 && (
          <div className={`dropzone ${over ? 'over' : ''}`} style={{ marginTop: 6 }}>
            <FolderOpen size={22} style={{ marginBottom: 6 }} />
            <div style={{ fontWeight: 600, color: 'var(--text)' }}>Importa tu material</div>
            <div style={{ fontSize: 12, margin: '4px 0 10px' }}>
              Con «Importar» se usan los archivos originales sin copiarlos. También puedes arrastrarlos aquí (se copian al proyecto).
            </div>
            <button className="btn sm primary" onClick={pick}>
              Elegir archivos
            </button>
          </div>
        )}
        {media.length > 0 && over && <div className="dropzone over" style={{ marginBottom: 8 }}>Suelta para copiar al proyecto</div>}
        {media.filter((m) => !m.derivedFrom).map((m) => (
          <MediaRow key={m.id} m={m} />
        ))}
        {media.length > 0 && (
          <p className="dim" style={{ fontSize: 11.5, marginTop: 10 }}>
            Arrastra un medio al timeline o haz doble clic para ponerlo al final.
          </p>
        )}
      </div>
    </>
  );
}

function MediaRow({ m }: { m: MediaItem }) {
  const Icon = KIND_ICON[m.kind];
  const add = () => m.status === 'ready' && apply({ op: 'addMediaClip', mediaId: m.id });
  return (
    <div
      className="media-item"
      draggable={m.status === 'ready'}
      onDragStart={(e) => e.dataTransfer.setData('application/x-cadencia-media', m.id)}
      onDoubleClick={add}
      title={m.path}
    >
      <div className="media-thumb">{m.thumbs ? <img src={`${m.thumbs.url}/001.jpg`} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Icon size={16} />}</div>
      <div style={{ minWidth: 0 }}>
        <div data-no-i18n style={{ fontWeight: 600, fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name}</div>
        <div className="mono dim" style={{ fontSize: 11, display: 'flex', gap: 6, alignItems: 'center' }}>
          {m.status === 'processing' ? (
            <>
              <Loader2 size={11} className="spin" /> proxy {Math.round((m.progress ?? 0) * 100)} %
            </>
          ) : m.status === 'error' ? (
            <span style={{ color: 'var(--coral)', display: 'flex', gap: 4, alignItems: 'center' }} title={m.error}>
              <AlertTriangle size={11} /> error
            </span>
          ) : (
            <>
              <span>{fmtSec(m.duration)}</span>
              {m.kind === 'video' && <span>{m.height}p</span>}
              {m.transcriptStatus === 'processing' && (
                <span title="Transcribiendo" style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
                  <Loader2 size={10} className="spin" /> transcribiendo
                </span>
              )}
              {m.transcriptStatus === 'ready' && (
                <span title="Transcripción lista" style={{ display: 'flex', gap: 3, alignItems: 'center', color: 'var(--green)' }}>
                  <Check size={10} /> transcrito
                </span>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const fmtSec = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------------- Transcripción ----------------

function TranscriptPanel() {
  const project = useEditor((s) => s.project)!;
  const playhead = useEditor((s) => s.playhead);
  const range = useEditor((s) => s.range);
  const status = useEditor((s) => s.status);
  const [query, setQuery] = useState('');
  const fps = project.fps;
  const words = useMemo(() => timelineWords(project), [project]);
  const lines = useMemo(() => toLines(words), [words]);
  const anchor = useRef<number | null>(null);
  const t = playhead / fps;
  const pending = project.media.some((m) => m.transcriptStatus === 'processing');

  const selectWords = (a: number, b: number) => {
    const [i, j] = a <= b ? [a, b] : [b, a];
    set({ range: { start: Math.round(words[i].s * fps), end: Math.round(words[j].e * fps) } });
  };

  return (
    <>
      <div className="panel-head">
        <ScrollText size={16} />
        <span className="panel-title">Transcripción</span>
        <span className="dim" style={{ fontSize: 12 }}>{words.length} palabras</span>
      </div>
      <div style={{ padding: '0 14px 8px', display: 'flex', gap: 6 }}>
        <input className="input" placeholder="Buscar palabra…" value={query} onChange={(e) => setQuery(e.target.value)} style={{ height: 28 }} />
        <button
          className="btn sm"
          disabled={!range}
          title="Cortar el texto seleccionado (Supr)"
          onClick={() => {
            if (!range) return;
            apply({ op: 'deleteRanges', ranges: [range] }, 'Cortar desde la transcripción');
            set({ range: null });
          }}
        >
          <Scissors size={13} /> Cortar
        </button>
        <button
          className="btn sm"
          disabled={!words.length}
          title="Crear subtítulos con la transcripción (usa el estilo activo)"
          onClick={() =>
            api
              .post(`/api/projects/${project.id}/captions`, {})
              .then((r) => toast(`${r.count} subtítulos creados en la pista «Subtítulos»`))
              .catch((e) => toast(e instanceof Error ? e.message : String(e), 'error'))
          }
        >
          <Captions size={13} /> Subtítulos
        </button>
      </div>
      <div className="panel-body scroll" style={{ fontSize: 13.5, lineHeight: 1.6 }} onMouseUp={() => (anchor.current = null)}>
        {!words.length && (
          <div className="empty">
            {pending ? (
              <>
                <Loader2 className="spin" size={16} /> <div>Transcribiendo con la GPU…</div>
              </>
            ) : status?.whisper ? (
              project.media.some((m) => m.hasAudio && m.transcriptStatus !== 'ready') ? (
                <>
                  <div style={{ marginBottom: 8 }}>Hay medios con voz sin transcribir.</div>
                  <button className="btn sm" onClick={() => api.post(`/api/projects/${project.id}/transcribe`)}>
                    <ScrollText size={13} /> Transcribir ahora
                  </button>
                </>
              ) : (
                'Todavía no hay voz en el timeline.'
              )
            ) : (
              <>
                <div style={{ marginBottom: 6 }}>La transcripción local no está instalada.</div>
                <div className="mono" style={{ fontSize: 11.5 }}>npm run setup:whisper</div>
                <div style={{ marginTop: 6 }}>Sin ella, Claude solo puede ver fotogramas y escuchar los silencios.</div>
              </>
            )}
          </div>
        )}
        {lines.map((line, li) => (
          <div key={li} className="tr-line" data-no-i18n>
            <span className="mono dim" style={{ fontSize: 11, paddingTop: 2, cursor: 'pointer' }} onClick={() => seek(line[0].s * fps)}>
              {fmtTime(Math.round(line[0].s * fps), fps)}
            </span>
            <div>
              {line.map((w) => {
                const idx = words.indexOf(w);
                const inRange = range && w.s * fps >= range.start - 1 && w.e * fps <= range.end + 1;
                const now = t >= w.s && t < w.e;
                const match = query && w.w.toLowerCase().includes(query.toLowerCase());
                return (
                  <span key={idx}>
                    <span
                      className={`tr-word ${inRange ? 'sel' : ''} ${now ? 'now' : ''}`}
                      style={match ? { background: 'rgba(240,160,64,.25)' } : undefined}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        anchor.current = idx;
                        selectWords(idx, idx);
                        seek(w.s * fps);
                      }}
                      onMouseEnter={() => anchor.current !== null && selectWords(anchor.current, idx)}
                    >
                      {w.w}
                    </span>{' '}
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {words.length > 0 && (
        <div className="dim" style={{ fontSize: 11.5, padding: '0 14px 12px' }}>
          Selecciona texto para elegir un trozo; pulsa Cortar o pídeselo a Claude.
        </div>
      )}
    </>
  );
}

// ---------------- Títulos ----------------

const PRESETS: { name: string; desc: string; Icon: typeof Type; text: Partial<TextProps>; dur: number }[] = [
  { name: 'Título', desc: 'Grande, entra con rebote', Icon: Type, dur: 3, text: { content: 'TRES PASOS', preset: 'title', anim: 'pop', y: 0.3, size: 130, uppercase: true, weight: 800 } },
  { name: 'Caption', desc: 'Frase abajo, palabra clave resaltada', Icon: Captions, dur: 2.5, text: { content: 'agrupa tareas parecidas', preset: 'caption', anim: 'fade', y: 0.78, size: 66, uppercase: false, weight: 800, highlight: ['tareas'] } },
  { name: 'Rótulo', desc: 'Nombre o dato, con fondo', Icon: Type, dur: 4, text: { content: 'Paula · Estudio', preset: 'lower', anim: 'slide', y: 0.86, size: 50, uppercase: false, weight: 600 } },
];

function TextPanel() {
  const playhead = useEditor((s) => s.playhead);
  const fps = useEditor((s) => s.project!.fps);
  return (
    <>
      <div className="panel-head">
        <Type size={16} />
        <span className="panel-title">Títulos</span>
      </div>
      <div className="panel-body scroll">
        <div className="dim" style={{ fontSize: 12, marginBottom: 8 }}>Se agregan en el cabezal ({fmtTime(playhead, fps)}). Luego edítalos en el inspector.</div>
        {PRESETS.map((p) => (
          <button
            key={p.name}
            className="media-item"
            style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'left', cursor: 'pointer' }}
            onClick={() => apply({ op: 'addText', start: get().playhead, dur: Math.round(p.dur * fps), text: localText(p.text) })}
          >
            <div className="media-thumb" style={{ background: 'var(--surface)' }}>
              <p.Icon size={16} />
            </div>
            <div>
              <div style={{ fontWeight: 600 }}>{p.name}</div>
              <div className="dim" style={{ fontSize: 12 }}>{p.desc}</div>
            </div>
          </button>
        ))}
        <Infographics />
        <TemplatesAndStickers />
        <div className="section-label">
          <Sparkles size={12} /> Con Claude
        </div>
        <div className="dim" style={{ fontSize: 12 }}>
          Selecciona un rango y pide «agrega captions» o «título animado con la idea principal».
        </div>
      </div>
    </>
  );
}

const GRAPHIC_ICON: Record<GraphicKind, typeof Type> = {
  counter: Hash,
  bars: ChartBar,
  list: ListOrdered,
  progress: Gauge,
  quote: Quote,
  card: IdCard,
  compare: Columns2,
  background: Layers,
};

/** Infografías animadas: se insertan en el cabezal con datos de ejemplo y se editan en el inspector. */
function Infographics() {
  const fps = useEditor((s) => s.project!.fps);
  return (
    <>
      <div className="section-label">
        <ChartBar size={12} /> Infografías
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
        {GRAPHIC_PRESETS.map((g) => {
          const Icon = GRAPHIC_ICON[g.kind];
          return (
            <button
              key={g.kind}
              className="btn sm"
              style={{ justifyContent: 'flex-start', height: 'auto', padding: '7px 8px', textAlign: 'left' }}
              title={g.desc}
              onClick={() => apply({ op: 'addText', start: get().playhead, dur: Math.round(g.dur * fps), text: localGraphic(g.text) })}
            >
              <Icon size={14} style={{ flex: 'none' }} />
              <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{g.name}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

/** Datos de ejemplo de una infografía, en el idioma de la interfaz. */
function localGraphic(t: Partial<TextProps>): Partial<TextProps> {
  const g = t.graphic!;
  return {
    ...localText(t),
    graphic: {
      ...g,
      ...(g.title ? { title: tr(g.title) } : {}),
      ...(g.suffix ? { suffix: tr(g.suffix.trim()) === g.suffix.trim() ? g.suffix : ' ' + tr(g.suffix.trim()) } : {}),
      ...(g.items ? { items: g.items.map((it) => ({ ...it, label: tr(it.label) })) } : {}),
    },
  };
}

/** Plantillas de texto animado (varias piezas) y stickers de emoji con movimiento. */
function TemplatesAndStickers() {
  const fps = useEditor((s) => s.project!.fps);
  const [loop, setLoop] = useState<NonNullable<TextProps['loop']>>('wiggle');
  const k = fps / 30;
  return (
    <>
      <div className="section-label">
        <LayoutTemplate size={12} /> Plantillas animadas
      </div>
      <div className="tpl-grid">
        {TEMPLATES.map((t) => (
          <button
            key={t.id}
            className="tpl-card"
            title={t.desc}
            onClick={() => apply({ op: 'addTemplate', start: get().playhead, name: `Plantilla ${t.n}`, items: t.items.map((it) => ({ at: Math.round(it.at * k), dur: Math.round(it.dur * k), text: localText(it.text) })) })}
          >
            <span
              className="tpl-sample"
              style={{
                fontFamily: fontStack(t.items[0].text.font),
                fontWeight: t.items[0].text.weight,
                fontStyle: t.items[0].text.italic ? 'italic' : undefined,
                color: t.items[0].text.color ?? '#fff',
                background: t.items[0].text.background ?? undefined,
                textShadow: t.items[0].text.glow ? `0 0 6px ${t.items[0].text.glow}, 0 0 14px ${t.items[0].text.glow}` : undefined,
                WebkitTextStroke: t.items[0].text.strokeWidth ? '1px #000' : undefined,
                borderRadius: `${t.items[0].text.radius ?? 0.3}em`,
              }}
            >
              {t.items[0].text.content}
            </span>
            <span className="tpl-name">{t.n}</span>
          </button>
        ))}
      </div>

      <div className="section-label" style={{ justifyContent: 'space-between' }}>
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <Smile size={12} /> Stickers
        </span>
        <select className="input" style={{ height: 22, width: 104, fontSize: 11 }} value={loop} onChange={(e) => setLoop(e.target.value as typeof loop)}>
          {STICKER_LOOPS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.n}
            </option>
          ))}
        </select>
      </div>
      {STICKER_GROUPS.map((g) => (
        <div key={g.n} style={{ marginBottom: 6 }}>
          <div className="dim" style={{ fontSize: 11, marginBottom: 3 }}>
            {g.n}
          </div>
          <div className="sticker-grid">
            {g.items.map((e) => (
              <button key={e} className="sticker" onClick={() => apply({ op: 'addTemplate', start: get().playhead, name: `Sticker ${e}`, items: [{ at: 0, dur: Math.round(fps * 2.5), text: STICKER_TEXT(e, loop) }] })}>
                {e}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="dim" style={{ fontSize: 11.5, lineHeight: 1.45 }}>
        Para que un sticker siga a una cara: selecciónalo y usa Movimiento → Seguimiento.
      </div>
    </>
  );
}

// ---------------- Historial ----------------

function HistoryPanel() {
  const history = useEditor((s) => s.history);
  const pid = useEditor((s) => s.project!.id);
  if (!history) return null;
  return (
    <>
      <div className="panel-head">
        <span className="panel-title">Historial</span>
        <span className="dim" style={{ fontSize: 12 }}>{history.entries.length} pasos</span>
      </div>
      <div className="panel-body scroll">
        {[...history.entries]
          .map((e, i) => ({ e, i }))
          .reverse()
          .map(({ e, i }) => (
            <button
              key={e.id}
              onClick={() => api.post(`/api/projects/${pid}/history/${e.id}`)}
              style={{
                display: 'flex',
                gap: 8,
                alignItems: 'center',
                width: '100%',
                textAlign: 'left',
                border: 0,
                borderRadius: 8,
                padding: '6px 8px',
                background: i === history.index ? 'var(--surface)' : 'transparent',
                opacity: i > history.index ? 0.45 : 1,
              }}
            >
              <span className="dot" style={{ background: e.author === 'claude' ? 'var(--violet)' : 'var(--coral)' }} />
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.label}</span>
              <span className="mono dim" style={{ fontSize: 10.5 }}>
                {new Date(e.at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}
              </span>
            </button>
          ))}
      </div>
    </>
  );
}

