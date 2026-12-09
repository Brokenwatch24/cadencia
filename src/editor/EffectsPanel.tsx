// Panel de efectos: looks (color + textura), ajustes de imagen, máscaras y LUTs .cube.
import { useEffect, useRef, useState } from 'react';
import { Aperture, Circle, Film, Loader2, ScanFace, Square, SquareDashed, Trash2, Upload, UserRound, WandSparkles, X } from 'lucide-react';
import type { Clip, ClipFx, ColorAdjust, Mask } from '../../shared/types';
import { Progress } from './MotionPanel';
import { api, apply, toast, useEditor } from '../state';
import { PropSlider } from './Inspector';

const LOOKS: { n: string; color: ColorAdjust; fx: ClipFx }[] = [
  { n: 'Película', color: { exposure: 2, contrast: 14, saturation: -12, temperature: 12 }, fx: { grain: 0.35, vignette: 0.4, mono: 0, sharpen: 0 } },
  { n: 'Blanco y negro', color: { exposure: 2, contrast: 22, saturation: 0, temperature: 0 }, fx: { mono: 1, grain: 0.25, vignette: 0.3, sharpen: 0 } },
  { n: 'Vintage', color: { exposure: 4, contrast: -8, saturation: -25, temperature: 32 }, fx: { grain: 0.55, vignette: 0.5, mono: 0, sharpen: 0 } },
  { n: 'Nítido', color: { exposure: 2, contrast: 10, saturation: 8, temperature: 0 }, fx: { sharpen: 0.5, grain: 0, vignette: 0, mono: 0 } },
  { n: 'Sueño', color: { exposure: 8, contrast: -18, saturation: -8, temperature: 10 }, fx: { vignette: 0.25, grain: 0.1, mono: 0, sharpen: 0 } },
  { n: 'Noche', color: { exposure: -6, contrast: 18, saturation: -20, temperature: -35 }, fx: { vignette: 0.55, grain: 0.3, mono: 0, sharpen: 0 } },
];

const MASKS: { n: string; Icon: typeof Square; m: Mask | null }[] = [
  { n: 'Sin máscara', Icon: SquareDashed, m: null },
  { n: 'Rectángulo', Icon: Square, m: { shape: 'rect', x: 0.5, y: 0.5, w: 0.7, h: 0.6, feather: 0.05, invert: false } },
  { n: 'Elipse', Icon: Circle, m: { shape: 'ellipse', x: 0.5, y: 0.45, w: 0.7, h: 0.5, feather: 0.25, invert: false } },
  { n: 'Mitad izquierda', Icon: Square, m: { shape: 'rect', x: 0.25, y: 0.5, w: 0.5, h: 1, feather: 0, invert: false } },
  { n: 'Mitad superior', Icon: Square, m: { shape: 'rect', x: 0.5, y: 0.25, w: 1, h: 0.5, feather: 0, invert: false } },
  { n: 'Círculo (PiP)', Icon: Circle, m: { shape: 'ellipse', x: 0.75, y: 0.22, w: 0.36, h: 0.2, feather: 0.03, invert: false } },
];

const err = (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error');

export function EffectsPanel() {
  const project = useEditor((s) => s.project)!;
  const selection = useEditor((s) => s.selection);
  const visual = project.clips.filter((c) => selection.includes(c.id) && (c.kind === 'video' || c.kind === 'image'));
  const c = visual[0];
  const targets = visual.length ? visual.map((x) => x.id) : project.clips.filter((x) => x.kind === 'video' || x.kind === 'image').map((x) => x.id);

  return (
    <>
      <div className="panel-head">
        <WandSparkles size={16} />
        <span className="panel-title">Efectos</span>
      </div>
      <div className="panel-body scroll">
        <div className="section-label" style={{ marginTop: 4 }}>
          <Film size={12} /> Looks {visual.length ? `· ${visual.length} clip${visual.length > 1 ? 's' : ''}` : '· todo el video'}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {LOOKS.map((l) => (
            <button key={l.n} className="chip" disabled={!targets.length} onClick={() => apply({ op: 'updateClips', ids: targets, patch: { color: l.color, fx: l.fx } }, `Look ${l.n}`)}>
              {l.n}
            </button>
          ))}
          <button
            className="chip"
            disabled={!targets.length}
            onClick={() =>
              apply(
                { op: 'updateClips', ids: targets, patch: { color: { exposure: 0, contrast: 0, saturation: 0, temperature: 0 }, fx: { vignette: null, grain: null, sharpen: null, mono: null } } },
                'Quitar look',
              )
            }
          >
            Original
          </button>
        </div>

        {!c ? (
          <div className="dim" style={{ fontSize: 12, marginTop: 14, lineHeight: 1.45 }}>
            Selecciona un clip de video para ajustar viñeta, grano, enfoque y máscara.
          </div>
        ) : (
          <>
            <div className="section-label">
              <Aperture size={12} /> Imagen
            </div>
            <PropSlider c={c} label="Viñeta" path="fx.vignette" min={0} max={1} step={0.01} fmt={(v) => `${Math.round(v * 100)}`} />
            <PropSlider c={c} label="Grano" path="fx.grain" min={0} max={1} step={0.01} fmt={(v) => `${Math.round(v * 100)}`} />
            <PropSlider c={c} label="Enfoque" path="fx.sharpen" min={0} max={1} step={0.01} fmt={(v) => `${Math.round(v * 100)}`} />
            <PropSlider c={c} label="B y N" path="fx.mono" min={0} max={1} step={0.01} fmt={(v) => `${Math.round(v * 100)} %`} />

            <div className="section-label">
              <Square size={12} /> Máscara
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {MASKS.map((mk) => (
                <button
                  key={mk.n}
                  className={`chip ${(!mk.m && !c.fx?.mask) || (mk.m && c.fx?.mask?.shape === mk.m.shape && c.fx.mask.x === mk.m.x && c.fx.mask.w === mk.m.w) ? 'coral' : ''}`}
                  onClick={() => apply({ op: 'updateClips', ids: [c.id], patch: { fx: { mask: mk.m } } }, mk.m ? `Máscara ${mk.n.toLowerCase()}` : 'Quitar máscara')}
                >
                  <mk.Icon size={11} /> {mk.n}
                </button>
              ))}
            </div>
            {c.kind === 'video' && <MaskFollow c={c} />}
            {c.fx?.mask && (
              <div style={{ marginTop: 8 }}>
                <PropSlider c={c} label="Centro X" path="fx.mask.x" min={0} max={1} step={0.005} fmt={(v) => `${Math.round(v * 100)} %`} />
                <PropSlider c={c} label="Centro Y" path="fx.mask.y" min={0} max={1} step={0.005} fmt={(v) => `${Math.round(v * 100)} %`} />
                <PropSlider c={c} label="Ancho" path="fx.mask.w" min={0.02} max={1.5} step={0.005} fmt={(v) => `${Math.round(v * 100)} %`} />
                <PropSlider c={c} label="Alto" path="fx.mask.h" min={0.02} max={1.5} step={0.005} fmt={(v) => `${Math.round(v * 100)} %`} />
                <PropSlider c={c} label="Borde suave" path="fx.mask.feather" min={0} max={1} step={0.01} fmt={(v) => `${Math.round(v * 100)}`} />
                <label className="style-part-row">
                  <input
                    type="checkbox"
                    checked={c.fx.mask.invert}
                    onChange={(e) => apply({ op: 'updateClips', ids: [c.id], patch: { fx: { mask: { invert: e.target.checked } } } }, 'Invertir máscara')}
                  />
                  Invertir (mostrar lo de fuera)
                </label>
                <div className="dim" style={{ fontSize: 11.5, lineHeight: 1.45, marginTop: 4 }}>
                  Lo que queda fuera deja ver las pistas de abajo: úsalo para pantalla dividida o imagen en imagen.
                </div>
              </div>
            )}
          </>
        )}

        <BgSection selectedMedia={visual.map((x) => x.mediaId ?? '')} />

        <LutSection />
      </div>
    </>
  );
}

const STRENGTH = [
  { n: 'Suave', v: 0.3 },
  { n: 'Medio', v: 0.6 },
  { n: 'Fuerte', v: 1 },
];

/** Fondo con IA: desenfocar o quitar el fondo detrás de las personas (MediaPipe, local). */
/** Máscara que sigue a la cara o a la persona del propio video (p. ej. para difuminar o resaltar a alguien). */
function MaskFollow({ c }: { c: Clip }) {
  const project = useEditor((s) => s.project)!;
  const [busy, setBusy] = useState(false);
  const fo = c.fx?.mask?.follow;
  const m = project.media.find((x) => x.id === c.mediaId);
  async function follow(target: 'face' | 'person') {
    setBusy(true);
    try {
      await api.post(`/api/projects/${project.id}/clips/${c.id}/mask-follow`, { target, scale: true });
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
        <button className={`chip ${fo?.target === 'face' ? 'coral' : ''}`} disabled={busy} onClick={() => follow('face')} title="La máscara se mueve con la cara (si no hay máscara, crea una elipse alrededor)">
          {busy ? <Loader2 size={11} className="spin" /> : <ScanFace size={11} />} Seguir la cara
        </button>
        <button className={`chip ${fo?.target === 'person' ? 'coral' : ''}`} disabled={busy} onClick={() => follow('person')}>
          <UserRound size={11} /> Seguir a la persona
        </button>
        {fo && (
          <button className="chip" disabled={busy} onClick={() => api.del(`/api/projects/${project.id}/clips/${c.id}/mask-follow`).catch(err)}>
            <X size={11} /> Dejar de seguir
          </button>
        )}
      </div>
      {m?.track?.status === 'processing' && <Progress value={m.track.progress ?? 0} label="Buscando caras" />}
      {fo && (
        <div className="dim" style={{ fontSize: 11.5, lineHeight: 1.45, marginTop: 4 }}>
          La máscara se mueve y cambia de tamaño con {fo.target === 'face' ? 'la cara' : 'la persona'}. Centro y tamaño se ajustan al principio del clip.
        </div>
      )}
    </div>
  );
}

function BgSection({ selectedMedia }: { selectedMedia: string[] }) {
  const project = useEditor((s) => s.project)!;
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    api.get('/api/background').then((r) => setOk(r.available)).catch(() => setOk(false));
  }, []);
  const all = project.media.filter((m) => m.kind === 'video' && m.status === 'ready');
  // con clips seleccionados, solo sus videos
  const videos = all.some((m) => selectedMedia.includes(m.id)) ? all.filter((m) => selectedMedia.includes(m.id)) : all;

  const set = (mid: string, mode: 'blur' | 'remove' | null, amount?: number) =>
    api.post(`/api/projects/${project.id}/media/${mid}/background`, { mode, amount }).catch(err);

  return (
    <>
      <div className="section-label">
        <UserRound size={12} /> Fondo con IA
      </div>
      {ok === false && (
        <div className="dim" style={{ fontSize: 12, lineHeight: 1.45 }}>
          Falta el modelo de segmentación. Instálalo con <code>npm run setup:fondo</code> y vuelve a abrir este panel.
        </div>
      )}
      {ok && !videos.length && <div className="dim" style={{ fontSize: 12 }}>Importa un video para usarlo.</div>}
      {ok &&
        videos.map((m) => {
          const bg = m.bg;
          const busy = bg?.status === 'processing';
          return (
            <div key={m.id} className="bg-item">
              <div className="audio-row" style={{ marginBottom: 0 }}>
                <span className="name">{m.name}</span>
                <select className="input" style={{ height: 24, width: 118, fontSize: 11.5 }} value={bg?.mode ?? ''} onChange={(e) => set(m.id, (e.target.value || null) as 'blur' | 'remove' | null, bg?.amount ?? 0.6)}>
                  <option value="">Fondo normal</option>
                  <option value="blur">Desenfocar</option>
                  <option value="remove">Quitar</option>
                </select>
              </div>
              {busy && (
                <div className="bg-progress">
                  <Loader2 size={11} className="spin" />
                  <div className="bar">
                    <i style={{ width: `${Math.round((bg.progress ?? 0) * 100)}%` }} />
                  </div>
                  <span>{Math.round((bg.progress ?? 0) * 100)} %</span>
                </div>
              )}
              {bg?.status === 'error' && <div className="bg-error">{bg.error}</div>}
              {bg?.mode === 'blur' && !busy && (
                <div style={{ display: 'flex', gap: 4, marginTop: 5 }}>
                  {STRENGTH.map((s) => (
                    <button key={s.n} className={`chip ${Math.abs(bg.amount - s.v) < 0.05 ? 'coral' : ''}`} style={{ height: 22 }} onClick={() => set(m.id, 'blur', s.v)}>
                      {s.n}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      {ok && (
        <div className="dim" style={{ fontSize: 11.5, lineHeight: 1.45, marginTop: 6 }}>
          Detecta a las personas fotograma a fotograma en tu equipo. Al quitarlo, se ven las pistas de abajo: pon ahí una imagen, un video o un color.
        </div>
      )}
    </>
  );
}

function LutSection() {
  const project = useEditor((s) => s.project)!;
  const [luts, setLuts] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const load = () => api.get('/api/luts').then(setLuts).catch(() => setLuts([]));
  useEffect(() => void load(), []);
  const videos = project.media.filter((m) => m.kind === 'video' && m.status === 'ready');

  async function upload(files: FileList) {
    for (const f of Array.from(files)) {
      try {
        const r = await api.post('/api/luts', { name: f.name, content: await f.text() });
        toast(`LUT «${r.name}» importado`);
      } catch (e) {
        err(e);
      }
    }
    load();
  }

  async function setLut(mid: string, name: string | null) {
    setBusy(mid);
    try {
      await api.post(`/api/projects/${project.id}/media/${mid}/lut`, { name });
      toast(name ? `LUT «${name}» aplicado` : 'LUT quitado');
    } catch (e) {
      err(e);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="section-label" style={{ justifyContent: 'space-between' }}>
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <Film size={12} /> LUTs
        </span>
        <button className="btn sm ghost" style={{ height: 22 }} onClick={() => file.current?.click()}>
          <Upload size={11} /> Importar .cube
        </button>
        <input ref={file} type="file" accept=".cube" multiple hidden onChange={(e) => e.target.files && upload(e.target.files)} />
      </div>
      {luts?.length === 0 && (
        <div className="dim" style={{ fontSize: 12, lineHeight: 1.45 }}>
          Importa tus LUTs (por ejemplo el oficial de DJI para D-Log M → Rec.709). Se aplican a cada video con la GPU, una vez.
        </div>
      )}
      {!!luts?.length &&
        videos.map((m) => (
          <div key={m.id} className="audio-row">
            <span className="name">{m.name}</span>
            {m.lut?.status === 'processing' || busy === m.id ? (
              <Loader2 size={12} className="spin dim" />
            ) : (
              <select className="input" style={{ height: 24, width: 130, fontSize: 11.5 }} value={m.lut?.name ?? ''} onChange={(e) => setLut(m.id, e.target.value || null)}>
                <option value="">Sin LUT</option>
                {luts.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            )}
          </div>
        ))}
      {!!luts?.length && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
          {luts.map((l) => (
            <span key={l} className="chip" style={{ height: 20, fontSize: 10.5 }}>
              {l}
              <Trash2
                size={10}
                style={{ cursor: 'pointer', marginLeft: 3 }}
                onClick={() =>
                  api
                    .del(`/api/luts/${encodeURIComponent(l)}`)
                    .then(load)
                    .catch(err)
                }
              />
            </span>
          ))}
        </div>
      )}
    </>
  );
}

