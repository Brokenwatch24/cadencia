import { graphicParts } from '../../shared/graphics';
import { timelineBeats } from '../../shared/audio';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Eye,
  EyeOff,
  Lock,
  LockOpen,
  Magnet,
  MousePointer2,
  Music,
  Plus,
  Redo2,
  Scissors,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Video,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
  AudioLines,
  ArrowRightLeft,
} from 'lucide-react';
import { clipEnd, fmtTime, maxDur, projectDuration, TRANSITION_LABEL } from '../../shared/ops';
import type { Clip, MediaItem, Multicam, Project, Track, TransitionKind } from '../../shared/types';
import { splitHere } from '../screens/Editor';
import { apply, get, redo, seek, set, undo, useEditor } from '../state';
import { useLiveProject } from './Viewer';

const RULER_H = 26;
const trackH = (t: Track) => (t.kind === 'video' ? 58 : t.kind === 'audio' ? 46 : 34);

type Drag =
  | { kind: 'move'; id: string; x0: number; y0: number; start0: number; track0: string; start: number; track: string; moved: boolean; shift: boolean; group?: string[] }
  | { kind: 'trimL' | 'trimR'; id: string; x0: number; start: number; end: number; moved: boolean }
  | { kind: 'range'; f0: number; f1: number; moved: boolean; x0: number }
  | { kind: 'scrub' };

export function Timeline({ height, onResize }: { height: number; onResize: (h: number) => void }) {
  const project = useLiveProject();
  const pps = useEditor((s) => s.pxPerSec);
  const playhead = useEditor((s) => s.playhead);
  const playing = useEditor((s) => s.playing);
  const selection = useEditor((s) => s.selection);
  const range = useEditor((s) => s.range);
  const snap = useEditor((s) => s.snap);
  const history = useEditor((s) => s.history);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const lanes = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const heads = useRef<HTMLDivElement>(null);
  const [viewW, setViewW] = useState(800);
  const fps = project.fps;
  const duration = projectDuration(project);
  const fToX = (f: number) => (f / fps) * pps;
  const xToF = (x: number) => Math.max(0, Math.round((x / pps) * fps));
  const width = Math.max(viewW, fToX(duration + fps * 15));

  useLayoutEffect(() => {
    const el = lanes.current!;
    const ro = new ResizeObserver(() => setViewW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // seguir el cabezal mientras reproduce
  useEffect(() => {
    const el = lanes.current;
    if (!el || !playing) return;
    const x = fToX(playhead);
    if (x > el.scrollLeft + el.clientWidth - 40 || x < el.scrollLeft) el.scrollLeft = Math.max(0, x - 80);
  }, [playhead, playing]);

  // zoom con Ctrl + rueda, anclado al ratón
  useEffect(() => {
    const el = lanes.current!;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const t = (el.scrollLeft + mouseX) / get().pxPerSec;
      const next = Math.max(4, Math.min(400, get().pxPerSec * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
      set({ pxPerSec: next });
      requestAnimationFrame(() => (el.scrollLeft = t * next - mouseX));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const localX = (clientX: number) => clientX - content.current!.getBoundingClientRect().left;

  const snapPoints = useMemo(() => {
    const pts = new Set<number>([0, playhead]);
    for (const c of project.clips) {
      pts.add(c.start);
      pts.add(clipEnd(c));
    }
    if (range) {
      pts.add(range.start);
      pts.add(range.end);
    }
    for (const m of project.markers) pts.add(m.f);
    // golpes del ritmo de la música
    for (const b of timelineBeats(project)) pts.add(b.f);
    return [...pts];
  }, [project.clips, project.markers, project.media, playhead, range]);

  /** Ajusta f al punto de imán más cercano (si está a menos de 8 px). */
  const snapF = (f: number, exclude?: Set<number>) => {
    if (!snap) return f;
    let best = f;
    let bestD = (8 / pps) * fps;
    for (const p of snapPoints) {
      if (exclude?.has(p)) continue;
      const d = Math.abs(p - f);
      if (d < bestD) (best = p), (bestD = d);
    }
    return best;
  };

  function begin(d: Drag) {
    dragRef.current = d;
    setDrag(d);
    const onMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur) return;
      const x = localX(e.clientX);
      let next: Drag = cur;
      if (cur.kind === 'scrub') {
        seek(xToF(x));
        return;
      }
      if (cur.kind === 'range') {
        const f1 = snapF(xToF(x));
        next = { ...cur, f1, moved: cur.moved || Math.abs(e.clientX - cur.x0) > 3 };
        if (next.moved) set({ range: { start: Math.min(cur.f0, f1), end: Math.max(cur.f0, f1) } });
      } else if (cur.kind === 'move') {
        const c = project.clips.find((k) => k.id === cur.id)!;
        const dx = e.clientX - cur.x0;
        let start = Math.max(0, cur.start0 + Math.round((dx / pps) * fps));
        const own = new Set([cur.start0, cur.start0 + c.dur]);
        const s1 = snapF(start, own);
        const s2 = snapF(start + c.dur, own) - c.dur;
        start = s1 !== start ? s1 : s2 !== start ? Math.max(0, s2) : start;
        if (cur.group) {
          const minStart = Math.min(...project.clips.filter((k) => cur.group!.includes(k.id)).map((k) => k.start));
          start = Math.max(cur.start0 - minStart, start);
          next = { ...cur, start, moved: cur.moved || Math.abs(dx) > 3 };
          dragRef.current = next;
          setDrag(next);
          return;
        }
        const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-track]') as HTMLElement | null;
        const tid = el?.dataset.track;
        const t = project.tracks.find((k) => k.id === tid);
        const ok = t && !t.locked && (c.kind === 'text' ? t.kind === 'text' : c.kind === 'audio' ? t.kind === 'audio' : t.kind === 'video');
        next = { ...cur, start, track: ok ? t!.id : cur.track, moved: cur.moved || Math.abs(dx) > 3 || Math.abs(e.clientY - cur.y0) > 6 };
      } else if (cur.kind === 'trimL' || cur.kind === 'trimR') {
        const c = project.clips.find((k) => k.id === cur.id)!;
        const f = snapF(xToF(x), new Set([c.start, clipEnd(c)]));
        if (cur.kind === 'trimL') {
          const minStart = c.kind === 'text' || c.kind === 'image' ? 0 : Math.max(0, c.start - Math.floor(c.in / c.speed));
          next = { ...cur, start: Math.min(Math.max(f, minStart), clipEnd(c) - 1), moved: true };
        } else {
          const limit = c.start + maxDur(project, c);
          next = { ...cur, end: Math.max(c.start + 1, Math.min(f, limit)), moved: true };
        }
      }
      dragRef.current = next;
      setDrag(next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const cur = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!cur) return;
      if (cur.kind === 'range' && !cur.moved) {
        set({ range: null, selection: [] });
        seek(cur.f0);
      } else if (cur.kind === 'move') {
        if (!cur.moved) {
          if (cur.shift) {
            const sel = get().selection;
            set({ selection: sel.includes(cur.id) ? sel.filter((x) => x !== cur.id) : [...sel, cur.id] });
          } else set({ selection: [cur.id] });
        } else if (cur.group && cur.start !== cur.start0) {
          const delta = cur.start - cur.start0;
          const moves = project.clips.filter((k) => cur.group!.includes(k.id)).map((k) => ({ id: k.id, start: k.start + delta }));
          apply({ op: 'moveClips', moves });
        } else if (cur.start !== cur.start0 || cur.track !== cur.track0) {
          apply({ op: 'moveClip', id: cur.id, start: cur.start, trackId: cur.track });
        }
      } else if ((cur.kind === 'trimL' || cur.kind === 'trimR') && cur.moved) {
        apply({ op: 'trimClip', id: cur.id, ...(cur.kind === 'trimL' ? { start: cur.start } : { end: cur.end }) });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  /** Geometría de un clip teniendo en cuenta lo que se está arrastrando. */
  const geom = (c: Clip) => {
    let start = c.start;
    let end = clipEnd(c);
    let track = c.trackId;
    if (drag?.kind === 'move' && drag.moved && drag.group?.includes(c.id)) {
      const d = drag.start - drag.start0;
      start = c.start + d;
      end = start + c.dur;
    } else if (drag?.kind === 'move' && drag.id === c.id && drag.moved) {
      start = drag.start;
      end = drag.start + c.dur;
      track = drag.track;
    } else if (drag?.kind === 'trimL' && drag.id === c.id) start = drag.start;
    else if (drag?.kind === 'trimR' && drag.id === c.id) end = drag.end;
    return { start, end, track };
  };

  const onDropMedia = (e: React.DragEvent, t: Track) => {
    const id = e.dataTransfer.getData('application/x-cadencia-media');
    if (!id) return;
    e.preventDefault();
    const m = project.media.find((x) => x.id === id);
    if (!m) return;
    const wants = m.kind === 'audio' ? 'audio' : 'video';
    const trackId = t.kind === wants ? t.id : project.tracks.find((k) => k.kind === wants)?.id;
    apply({ op: 'addMediaClip', mediaId: id, trackId, start: snapF(xToF(localX(e.clientX))) });
  };

  const sel1 = selection.length ? selection : undefined;
  const canUndo = !!history && history.index > 0;
  const canRedo = !!history && history.index < history.entries.length - 1;

  return (
    <section className="area-tl panel tl" style={{ position: 'relative' }}>
      <div
        title="Arrastra para cambiar la altura"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 5, cursor: 'ns-resize', zIndex: 10 }}
        onPointerDown={(e) => {
          const y0 = e.clientY;
          const h0 = height;
          const mv = (ev: PointerEvent) => onResize(Math.max(170, Math.min(window.innerHeight - 260, h0 - (ev.clientY - y0))));
          const up = () => (window.removeEventListener('pointermove', mv), window.removeEventListener('pointerup', up));
          window.addEventListener('pointermove', mv);
          window.addEventListener('pointerup', up);
        }}
      />
      <div className="tl-toolbar">
        <button className="btn sm" title="Seleccionar (V)">
          <MousePointer2 size={13} /> Seleccionar <kbd>V</kbd>
        </button>
        <button className="btn sm" onClick={splitHere} title="Cortar en el cabezal (S)">
          <Scissors size={13} /> Cortar <kbd>S</kbd>
        </button>
        <button className="btn sm" disabled={!sel1} onClick={() => sel1 && apply({ op: 'deleteClips', ids: sel1, ripple: true })} title="Borrar y cerrar el hueco (Shift+Supr)">
          <Trash2 size={13} /> Borrar y cerrar
        </button>
        <button className={`btn sm ${snap ? '' : 'ghost'}`} onClick={() => set({ snap: !snap })} title="Imán (N)" style={snap ? { borderColor: 'var(--coral)', color: 'var(--coral)' } : undefined}>
          <Magnet size={13} /> Imán <kbd>N</kbd>
        </button>
        <button className="btn ghost icon sm" disabled={!canUndo} onClick={() => undo()} title="Deshacer (Ctrl+Z)">
          <Undo2 size={14} />
        </button>
        <button className="btn ghost icon sm" disabled={!canRedo} onClick={() => redo()} title="Rehacer (Ctrl+Shift+Z)">
          <Redo2 size={14} />
        </button>
        <span style={{ flex: 1 }} />
        <span className="dim" style={{ fontSize: 11.5, display: 'flex', gap: 10, alignItems: 'center' }}>
          <span style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <span className="dot" style={{ background: 'var(--violet)' }} /> Claude
          </span>
          <span style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <span className="dot" style={{ background: 'var(--coral)' }} /> Tu selección
          </span>
        </span>
        <button className="btn ghost icon sm" onClick={() => set({ pxPerSec: Math.max(4, pps / 1.25) })} title="Alejar (−)">
          <ZoomOut size={14} />
        </button>
        <button className="btn ghost icon sm" onClick={() => set({ pxPerSec: Math.min(400, pps * 1.25) })} title="Acercar (+)">
          <ZoomIn size={14} />
        </button>
      </div>

      <div className="tl-main">
        <div className="tl-heads" ref={heads}>
          <div style={{ height: RULER_H, borderBottom: '1px solid var(--line)', display: 'flex', alignItems: 'center', padding: '0 8px', gap: 4 }}>
            <button className="btn ghost sm" style={{ height: 20, padding: '0 6px', fontSize: 11 }} onClick={() => apply({ op: 'addTrack', kind: 'video' })} title="Nueva pista de video">
              <Plus size={11} /> V
            </button>
            <button className="btn ghost sm" style={{ height: 20, padding: '0 6px', fontSize: 11 }} onClick={() => apply({ op: 'addTrack', kind: 'audio' })} title="Nueva pista de audio">
              <Plus size={11} /> A
            </button>
          </div>
          {project.tracks.map((t) => (
            <TrackHead key={t.id} t={t} />
          ))}
        </div>

        <div className="tl-lanes scroll" ref={lanes} onScroll={(e) => heads.current && (heads.current.scrollTop = (e.target as HTMLElement).scrollTop)}>
          <div ref={content} style={{ width, position: 'relative', minHeight: '100%' }}>
            <Ruler width={width} pps={pps} fps={fps} markers={project.markers} onDown={(e) => (seek(xToF(localX(e.clientX))), begin({ kind: 'scrub' }))} />
            {project.tracks.map((t) => (
              <div
                key={t.id}
                className="tl-lane"
                data-track={t.id}
                style={{ height: trackH(t), opacity: t.hidden ? 0.45 : 1, background: drag?.kind === 'move' && drag.moved && drag.track === t.id ? 'rgba(255,255,255,.025)' : undefined }}
                onPointerDown={(e) => {
                  if (e.button !== 0 || (e.target as HTMLElement).closest('.clip')) return;
                  const f = xToF(localX(e.clientX));
                  begin({ kind: 'range', f0: f, f1: f, moved: false, x0: e.clientX });
                }}
                onDragOver={(e) => e.dataTransfer.types.includes('application/x-cadencia-media') && e.preventDefault()}
                onDrop={(e) => onDropMedia(e, t)}
              >
                {project.clips
                  .filter((c) => geom(c).track === t.id)
                  .map((c) => {
                    const g = geom(c);
                    return (
                      <ClipView
                        key={c.id}
                        c={c}
                        t={t}
                        project={project}
                        left={fToX(g.start)}
                        w={Math.max(4, fToX(g.end - g.start))}
                        pps={pps}
                        selected={selection.includes(c.id)}
                        dragging={drag?.kind === 'move' && drag.moved && (drag.id === c.id || !!drag.group?.includes(c.id))}
                        onDown={(e, part) => {
                          if (e.button !== 0 || t.locked) return;
                          e.stopPropagation();
                          if (part === 'body') {
                            // arrastrar uno de varios seleccionados mueve el grupo entero
                            const sel = get().selection;
                            const group = !e.shiftKey && sel.length > 1 && sel.includes(c.id) ? sel : undefined;
                            begin({ kind: 'move', id: c.id, x0: e.clientX, y0: e.clientY, start0: c.start, track0: c.trackId, start: c.start, track: c.trackId, moved: false, shift: e.shiftKey, group });
                          }
                          else {
                            if (!get().selection.includes(c.id)) set({ selection: [c.id] });
                            begin({ kind: part, id: c.id, x0: e.clientX, start: c.start, end: clipEnd(c), moved: false });
                          }
                        }}
                      />
                    );
                  })}
                {t.kind === 'video' && !drag && <Junctions clips={project.clips.filter((c) => c.trackId === t.id)} fToX={fToX} locked={t.locked} />}
              </div>
            ))}

            {range && (
              <>
                <div className="range" style={{ left: fToX(range.start), width: fToX(range.end - range.start), top: RULER_H }} />
                {!drag && <RangePop left={fToX((range.start + range.end) / 2)} fps={fps} range={range} />}
              </>
            )}
            <div className="playhead" style={{ left: fToX(playhead) }} />
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------------- partes ----------------

/** Puntos de corte entre clips pegados: un botón para poner o editar la transición. */
function Junctions({ clips, fToX, locked }: { clips: Clip[]; fToX: (f: number) => number; locked: boolean }) {
  const [open, setOpen] = useState<{ id: string; x: number; y: number } | null>(null);
  const sorted = [...clips].sort((a, b) => a.start - b.start);
  const joins = sorted.slice(1).filter((c, i) => c.kind !== 'text' && Math.abs(sorted[i].start + sorted[i].dur - c.start) <= 1);
  return (
    <>
      {joins.map((c) => (
        <div key={c.id} className={`junction ${c.transitionIn ? 'has' : ''}`} style={{ left: fToX(c.start) }} onPointerDown={(e) => e.stopPropagation()}>
          {c.transitionIn && <div className="tr-span" style={{ width: Math.max(6, fToX(c.transitionIn.dur)), left: -Math.max(6, fToX(c.transitionIn.dur)) / 2 }} />}
          <button
            className="jbtn"
            disabled={locked}
            title={c.transitionIn ? `Transición: ${TRANSITION_LABEL[c.transitionIn.kind]}` : 'Agregar transición'}
            onClick={(e) => {
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setOpen(open?.id === c.id ? null : { id: c.id, x: r.left + r.width / 2, y: r.top });
            }}
          >
            {c.transitionIn ? <ArrowRightLeft size={10} /> : <Plus size={10} />}
          </button>
          {open?.id === c.id && <TransitionPop c={c} at={open} onClose={() => setOpen(null)} />}
        </div>
      ))}
    </>
  );
}

const TR_KINDS: TransitionKind[] = ['crossfade', 'black', 'white', 'slide', 'push', 'zoom', 'blur', 'wipe'];

export function TransitionPop({ c, at, onClose }: { c: Clip; at?: { x: number; y: number }; onClose: () => void }) {
  const cur = c.transitionIn;
  const [dur, setDur] = useState(cur?.dur ?? 12);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onClose();
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, []);
  const setT = (kind: TransitionKind | null, d = dur) => apply({ op: 'setTransition', id: c.id, transition: kind ? { kind, dur: d } : null });
  return (
    <div
      ref={ref}
      className="tr-pop panel"
      style={at ? { position: 'fixed', left: Math.max(8, Math.min(window.innerWidth - 290, at.x - 140)), bottom: window.innerHeight - at.y + 8, top: 'auto' } : undefined}
    >
      <div className="section-label" style={{ margin: '0 0 6px' }}>Transición</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
        {TR_KINDS.map((k) => (
          <button key={k} className={`chip ${cur?.kind === k ? 'coral' : ''}`} style={{ justifyContent: 'center' }} onClick={() => setT(k)}>
            {TRANSITION_LABEL[k]}
          </button>
        ))}
      </div>
      <div className="prop-row" style={{ marginTop: 8 }}>
        <label>Duración</label>
        <input type="range" min={4} max={45} step={1} value={dur} onChange={(e) => setDur(Number(e.target.value))} onPointerUp={() => cur && setT(cur.kind, dur)} />
        <span className="val">{(dur / 30).toFixed(2)} s</span>
        <span />
      </div>
      {cur && (
        <button className="btn sm ghost" style={{ marginTop: 4 }} onClick={() => (setT(null), onClose())}>
          <X size={12} /> Quitar transición
        </button>
      )}
    </div>
  );
}

function TrackHead({ t }: { t: Track }) {
  const Icon = t.kind === 'video' ? Video : t.kind === 'text' ? Type : t.name.toLowerCase().includes('música') ? Music : AudioLines;
  const upd = (patch: Partial<Track>) => apply({ op: 'updateTrack', id: t.id, patch });
  return (
    <div className="tl-head" style={{ height: trackH(t) }}>
      <span className="name">
        <Icon size={13} color="var(--dim)" /> {t.name}
      </span>
      {t.kind !== 'audio' && (
        <button className={`tbtn ${t.hidden ? 'on' : ''}`} onClick={() => upd({ hidden: !t.hidden })} title={t.hidden ? 'Mostrar pista' : 'Ocultar pista'}>
          {t.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
        </button>
      )}
      {t.kind !== 'text' && (
        <button className={`tbtn ${t.muted ? 'on' : ''}`} onClick={() => upd({ muted: !t.muted })} title={t.muted ? 'Activar sonido' : 'Silenciar pista'}>
          {t.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
        </button>
      )}
      <button className={`tbtn ${t.locked ? 'on' : ''}`} onClick={() => upd({ locked: !t.locked })} title={t.locked ? 'Desbloquear' : 'Bloquear'}>
        {t.locked ? <Lock size={12} /> : <LockOpen size={12} />}
      </button>
    </div>
  );
}

function Ruler({ width, pps, fps, markers, onDown }: { width: number; pps: number; fps: number; markers: Project['markers']; onDown: (e: React.PointerEvent) => void }) {
  const step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120].find((s) => s * pps >= 70) ?? 300;
  const ticks = [];
  for (let s = 0; s * pps < width; s += step) ticks.push(s);
  return (
    <div className="tl-ruler" onPointerDown={onDown}>
      {ticks.map((s) => (
        <div key={s} className="tick" style={{ left: s * pps }}>
          {fmtTime(Math.round(s * fps), fps)}
        </div>
      ))}
      {markers.map((m) => (
        <div key={m.id} className="marker" style={{ left: (m.f / fps) * pps }} title={m.label}>
          <span style={{ background: m.author === 'claude' ? 'var(--violet)' : 'var(--amber)' }} />
        </div>
      ))}
    </div>
  );
}

function RangePop({ left, range, fps }: { left: number; range: { start: number; end: number }; fps: number }) {
  return (
    <div className="range-pop" style={{ left }} onPointerDown={(e) => e.stopPropagation()}>
      <button className="btn sm violet" onClick={() => set((s) => ({ composerFocus: s.composerFocus + 1 }))}>
        <Sparkles size={12} /> Pedir a Claude
      </button>
      <span className="mono dim" style={{ fontSize: 11, alignSelf: 'center' }}>
        {fmtTime(range.start, fps, true)}–{fmtTime(range.end, fps, true)} · {((range.end - range.start) / fps).toFixed(1)} s
      </span>
      <button className="btn sm" title="Quitar este tramo y cerrar el hueco (Supr)" onClick={() => (apply({ op: 'deleteRanges', ranges: [range] }), set({ range: null }))}>
        <Scissors size={12} /> Quitar tramo
      </button>
      <button className="btn ghost icon sm" onClick={() => set({ range: null })} title="Quitar selección (Esc)">
        <X size={13} />
      </button>
    </div>
  );
}

interface ClipProps {
  c: Clip;
  t: Track;
  project: Project;
  left: number;
  w: number;
  pps: number;
  selected: boolean;
  dragging: boolean;
  onDown: (e: React.PointerEvent, part: 'body' | 'trimL' | 'trimR') => void;
}

function clipColor(c: Clip, t: Track) {
  if (c.kind === 'text') return 'var(--track-text)';
  if (c.kind === 'audio') return t.name.toLowerCase().includes('música') ? 'var(--track-music)' : 'var(--track-audio)';
  return t.id === 'V1' ? 'var(--track-video)' : 'var(--track-broll)';
}

function ClipView({ c, t, project, left, w, pps, selected, dragging, onDown }: ClipProps) {
  const m = project.media.find((x) => x.id === c.mediaId);
  const h = trackH(t) - 8;
  const fps = project.fps;
  // los keyframes generados por el seguimiento son demasiados para dibujarlos
  const kfFrames = selected && !c.follow ? [...new Set(Object.values(c.keyframes).flatMap((l) => l?.map((k) => k.f) ?? []))] : [];
  const mc = project.multicam?.trackIds.includes(c.trackId) ? project.multicam : undefined;
  return (
    <div
      className={`clip ${selected ? 'sel' : ''} ${c.pendingRun ? 'pending' : ''}`}
      style={{ left, width: w, background: clipColor(c, t), opacity: dragging ? 0.85 : 1, cursor: t.locked ? 'not-allowed' : undefined }}
      onPointerDown={(e) => onDown(e, 'body')}
      title={`${c.label ?? ''} · ${(c.dur / fps).toFixed(2)} s${c.speed !== 1 ? ` · ${c.speed}×` : ''}`}
    >
      {c.kind === 'video' && m?.thumbs && <Thumbs m={m} c={c} w={w} h={h} pps={pps} fps={fps} />}
      {c.kind === 'image' && m?.thumbs && (
        <div className="thumbs">
          <img src={`${m.thumbs.url}/001.jpg`} alt="" style={{ height: '100%' }} />
        </div>
      )}
      {m?.hasAudio && (c.kind === 'video' || c.kind === 'audio') && <Wave m={m} c={c} w={w} h={c.kind === 'audio' ? h : 18} fps={fps} muted={c.muted || t.muted} />}
      {m?.beats && (c.kind === 'audio' || c.kind === 'video') && <Beats m={m} c={c} pps={pps} fps={fps} />}
      {c.author === 'claude' && <div className="claude-strip" />}
      {mc && <AngleShade mc={mc} c={c} pps={pps} fps={fps} />}
      <div className="clip-label">
        {c.author === 'claude' && <Bot size={10} style={{ verticalAlign: -1, marginRight: 3 }} />}
        {c.text?.graphic ? (
          <span>
            {graphicParts(c.text).name}
            {graphicParts(c.text).what && <span data-no-i18n> · {graphicParts(c.text).what}</span>}
          </span>
        ) : (
          <span data-no-i18n>{c.kind === 'text' ? c.text?.content : c.label}</span>
        )}
        {c.speed !== 1 && <span style={{ opacity: 0.7 }}> · {c.speed}×</span>}
        {c.ramp && <span style={{ opacity: 0.8 }}> · rampa {c.ramp.preset.toLowerCase()}</span>}
        {m?.derivedKind === 'stab' && <span style={{ opacity: 0.8 }}> · estable</span>}
        {c.follow && <span style={{ opacity: 0.8 }}> · sigue {c.follow.target === 'face' ? 'la cara' : 'a la persona'}</span>}
        {c.muted && <VolumeX size={10} style={{ verticalAlign: -1, marginLeft: 4 }} />}
      </div>
      {kfFrames.map((f) => (
        <span key={f} className="kf" style={{ left: (f / fps) * pps }} />
      ))}
      <div className="handle l" onPointerDown={(e) => onDown(e, 'trimL')} />
      <div className="handle r" onPointerDown={(e) => onDown(e, 'trimR')} />
    </div>
  );
}

/** Marcas de los golpes del ritmo sobre el clip (los fuertes, más altos). */
/** Multicámara: oscurece los tramos en que este ángulo no es el que se ve. */
function AngleShade({ mc, c, pps, fps }: { mc: Multicam; c: Clip; pps: number; fps: number }) {
  const spans: { a: number; b: number }[] = [];
  const cuts = mc.cuts.length ? mc.cuts : [{ f: 0, trackId: mc.trackIds[0] }];
  for (let i = 0; i < cuts.length; i++) {
    const a = i === 0 ? 0 : cuts[i].f;
    const b = cuts[i + 1]?.f ?? Infinity;
    if (cuts[i].trackId === c.trackId) continue;
    const s = Math.max(a, c.start);
    const e = Math.min(b, c.start + c.dur);
    if (e > s) spans.push({ a: s - c.start, b: e - c.start });
  }
  return (
    <>
      {spans.map((s, i) => (
        <div key={i} className="angle-off" style={{ left: (s.a / fps) * pps, width: ((s.b - s.a) / fps) * pps }} />
      ))}
    </>
  );
}

function Beats({ m, c, pps, fps }: { m: MediaItem; c: Clip; pps: number; fps: number }) {
  const beats = m.beats!;
  const spacing = beats.length > 1 ? ((beats[1] - beats[0]) / c.speed) * pps : 99;
  const onlyStrong = spacing < 6;
  const out = [];
  for (let i = 0; i < beats.length; i++) {
    const strong = i % 4 === (m.downbeat ?? 0) % 4;
    if (onlyStrong && !strong) continue;
    const x = ((beats[i] * fps - c.in) / c.speed / fps) * pps;
    if (x < 0 || x > (c.dur / fps) * pps) continue;
    out.push(<span key={i} className={`beat ${strong ? 'strong' : ''}`} style={{ left: x }} />);
  }
  return <>{out}</>;
}

function Thumbs({ m, c, w, h, pps, fps }: { m: MediaItem; c: Clip; w: number; h: number; pps: number; fps: number }) {
  const th = m.thumbs!;
  const tileW = Math.max(20, Math.round(h * (m.width / Math.max(1, m.height))));
  const n = Math.min(60, Math.ceil(w / tileW));
  const tiles = [];
  for (let i = 0; i < n; i++) {
    const tSrc = c.in / fps + ((i * tileW) / pps) * c.speed;
    const idx = Math.min(th.count, Math.max(1, Math.floor(tSrc / th.step) + 1));
    tiles.push(<img key={i} src={`${th.url}/${String(idx).padStart(3, '0')}.jpg`} alt="" style={{ width: tileW }} loading="lazy" />);
  }
  return <div className="thumbs">{tiles}</div>;
}

function Wave({ m, c, w, h, fps, muted }: { m: MediaItem; c: Clip; w: number; h: number; fps: number; muted: boolean }) {
  const peaks = useEditor((s) => s.peaks[m.id]);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !peaks) return;
    const dpr = window.devicePixelRatio || 1;
    const W = Math.min(8000, Math.max(1, Math.round(w)));
    cv.width = W * dpr;
    cv.height = h * dpr;
    const ctx = cv.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, h);
    ctx.fillStyle = muted ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.55)';
    const a = (c.in / fps) * 50;
    const span = ((c.dur * c.speed) / fps) * 50;
    for (let x = 0; x < W; x += 2) {
      const i0 = Math.floor(a + (x / W) * span);
      const i1 = Math.max(i0 + 1, Math.floor(a + ((x + 2) / W) * span));
      let mx = 0;
      for (let i = i0; i < i1 && i < peaks.length; i++) mx = Math.max(mx, peaks[i]);
      const bh = Math.max(1, Math.sqrt(mx) * h * 0.9 * Math.min(1.5, c.volume * Math.pow(10, (c.gain ?? 0) / 20)));
      ctx.fillRect(x, (h - bh) / 2, 1.4, bh);
    }
  }, [peaks, c.in, c.dur, c.speed, c.volume, c.gain, w, h, fps, muted]);
  return <canvas ref={ref} style={{ height: h }} />;
}
