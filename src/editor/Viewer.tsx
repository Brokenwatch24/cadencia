import { useEffect, useMemo, useRef, useState } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import { Pause, Play, ScanLine, SkipBack, SkipForward } from 'lucide-react';
import { fmtTime, projectDuration } from '../../shared/ops';
import { ASPECTS, type Project } from '../../shared/types';
import { Main } from '../remotion/Main';
import { CanvasEditor } from './CanvasEditor';
import { player, seek, set, togglePlay, useEditor } from '../state';

/** Proyecto con los cambios locales que aún se están arrastrando en el inspector. */
export function useLiveProject(): Project {
  const project = useEditor((s) => s.project)!;
  const preview = useEditor((s) => s.preview);
  return useMemo(() => {
    if (!preview) return project;
    const p = structuredClone(project);
    for (const c of p.clips) if (preview[c.id]) merge(c, preview[c.id]);
    return p;
  }, [project, preview]);
}

function merge(t: any, patch: any) {
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && t[k] && typeof t[k] === 'object') merge(t[k], v);
    else t[k] = v;
  }
}

export function Viewer() {
  const project = useLiveProject();
  const playing = useEditor((s) => s.playing);
  const playhead = useEditor((s) => s.playhead);
  const ref = useRef<PlayerRef>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 400, h: 400 });
  const [safe, setSafe] = useState(false);
  const { w, h } = ASPECTS[project.aspect];
  const duration = Math.max(1, projectDuration(project));

  useEffect(() => {
    const el = stage.current!;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth - 16, h: el.clientHeight - 16 }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const p = ref.current;
    if (!p) return;
    player.ref = p;
    const onFrame = (e: { detail: { frame: number } }) => set({ playhead: e.detail.frame });
    const onPlay = () => set({ playing: true });
    const onPause = () => set({ playing: false });
    p.addEventListener('frameupdate', onFrame);
    p.addEventListener('play', onPlay);
    p.addEventListener('pause', onPause);
    p.addEventListener('ended', onPause);
    return () => {
      p.removeEventListener('frameupdate', onFrame);
      p.removeEventListener('play', onPlay);
      p.removeEventListener('pause', onPause);
      p.removeEventListener('ended', onPause);
      if (player.ref === p) player.ref = null;
    };
  }, [project.aspect]);

  const scale = Math.min(box.w / w, box.h / h);
  const size = { width: Math.max(10, Math.floor(w * scale)), height: Math.max(10, Math.floor(h * scale)) };
  const inputProps = useMemo(() => ({ project }), [project]);

  return (
    <section className="area-view panel">
      <div className="viewer-stage" ref={stage}>
        <div className="viewer-canvas" style={size}>
          <div data-no-i18n style={{ display: 'contents' }}>
          <Player
            key={project.aspect}
            ref={ref}
            component={Main}
            inputProps={inputProps}
            durationInFrames={duration}
            fps={project.fps}
            compositionWidth={w}
            compositionHeight={h}
            style={size}
            controls={false}
            clickToPlay={false}
            doubleClickToFullscreen
            spaceKeyToPlayOrPause={false}
            moveToBeginningWhenEnded={false}
            acknowledgeRemotionLicense
            initialFrame={Math.min(playhead, duration - 1)}
          />
          {project.clips.length > 0 && <CanvasEditor project={project} k={scale} />}
          </div>
          {project.clips.length === 0 && (
            <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: 'var(--dim)', textAlign: 'center', padding: 20, fontSize: 12.5 }}>
              Importa clips y arrástralos al timeline
            </div>
          )}
          {safe && project.aspect === '9:16' && <SafeZones />}
        </div>
      </div>
      <div className="viewer-bar">
        <button className="btn ghost icon sm" onClick={() => seek(0)} title="Inicio (Inicio)">
          <SkipBack size={15} />
        </button>
        <button className="playbtn" onClick={togglePlay} title="Reproducir / pausa (Espacio)">
          {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" style={{ marginLeft: 2 }} />}
        </button>
        <button className="btn ghost icon sm" onClick={() => seek(duration)} title="Final (Fin)">
          <SkipForward size={15} />
        </button>
        <span className="mono" style={{ fontSize: 14, fontWeight: 500 }}>{fmtTime(playhead, project.fps, true)}</span>
        <span className="mono dim">/ {fmtTime(duration, project.fps, true)}</span>
        <span style={{ flex: 1 }} />
        {project.aspect === '9:16' && (
          <button className={`chip ${safe ? 'coral' : ''}`} onClick={() => setSafe(!safe)} title="Mostrar dónde tapa la interfaz de TikTok / Reels">
            <ScanLine size={12} /> Zonas seguras
          </button>
        )}
        <span className="dim mono" style={{ fontSize: 11 }}>proxy 720p</span>
      </div>
    </section>
  );
}

/** Aproximación de la interfaz de TikTok/Reels sobre un lienzo 9:16. */
function SafeZones() {
  const zone = { position: 'absolute' as const, background: 'rgba(242,118,106,.18)', border: '1px dashed rgba(242,118,106,.7)' };
  return (
    <div className="safe-zone">
      <div style={{ ...zone, left: 0, right: 0, top: 0, height: '9%' }} />
      <div style={{ ...zone, left: 0, right: 0, bottom: 0, height: '20%' }} />
      <div style={{ ...zone, right: 0, top: '38%', bottom: '20%', width: '15%' }} />
    </div>
  );
}
