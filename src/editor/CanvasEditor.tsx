// Edición directa sobre el visor: clic para seleccionar, arrastrar para mover (con guías de centro),
// esquinas para escalar, manija superior para girar y bordes laterales para el ancho de los textos.
// Si la propiedad está animada, el cambio se guarda como keyframe en el cabezal.
import { useEffect, useRef, useState } from 'react';
import { propAt } from '../../shared/anim';
import type { Op } from '../../shared/ops';
import type { Clip, Project } from '../../shared/types';
import { ASPECTS } from '../../shared/types';
import { apply, get, set, useEditor } from '../state';

type TProp = 'x' | 'y' | 'scale' | 'rotation';

interface Box {
  clip: Clip;
  cx: number; // centro en px del lienzo
  cy: number;
  w: number; // tamaño ya escalado
  h: number;
  rot: number; // grados
}

type Mode = 'move' | 'scale' | 'rotate' | 'width-l' | 'width-r';

interface Drag {
  mode: Mode;
  clip: Clip;
  rel: number;
  start: { x: number; y: number };
  box: Box;
  base: { x: number; y: number; scale: number; rotation: number; tx: number; ty: number; size: number; width: number };
  moved: boolean;
}

const SNAP_PX = 7;

export function CanvasEditor({ project, k }: { project: Project; k: number }) {
  const playhead = useEditor((s) => s.playhead);
  const selection = useEditor((s) => s.selection);
  const el = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [guides, setGuides] = useState<{ v: boolean; h: boolean }>({ v: false, h: false });
  const [, setTick] = useState(0);
  const { w: W, h: H } = ASPECTS[project.aspect];

  // el alto de los textos depende de cómo los dibuja el reproductor: se vuelve a medir en cada cuadro
  const sizes = useRef(new Map<string, { w: number; h: number }>());
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      let changed = false;
      const root = el.current?.parentElement;
      root?.querySelectorAll<HTMLElement>('[data-clip-id]').forEach((n) => {
        const id = n.dataset.clipId!;
        const prev = sizes.current.get(id);
        if (prev?.w !== n.offsetWidth || prev?.h !== n.offsetHeight) {
          sizes.current.set(id, { w: n.offsetWidth, h: n.offsetHeight });
          changed = true;
        }
      });
      if (changed) setTick((t) => t + 1);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  /** Clips visibles en el cabezal, del de más arriba al de más abajo. */
  const visible = (): Box[] => {
    const out: Box[] = [];
    for (const t of project.tracks) {
      if (t.kind === 'audio' || t.hidden) continue;
      const c = project.clips.find((x) => x.trackId === t.id && playhead >= x.start && playhead < x.start + x.dur);
      if (!c) continue;
      const b = boxOf(c, playhead - c.start);
      if (b) out.push(b);
    }
    return out;
  };

  const boxOf = (c: Clip, rel: number): Box | null => {
    const s = propAt(c, 'scale', rel);
    const x = propAt(c, 'x', rel);
    const y = propAt(c, 'y', rel);
    const rot = propAt(c, 'rotation', rel);
    if (c.kind === 'text') {
      const t = c.text!;
      const m = sizes.current.get(c.id);
      if (!m) return null;
      return { clip: c, cx: (t.x ?? 0.5) * W + x, cy: t.y * H + y, w: m.w * s, h: m.h * s, rot };
    }
    return { clip: c, cx: W / 2 + x, cy: H / 2 + y, w: W * s, h: H * s, rot };
  };

  const toCanvas = (e: { clientX: number; clientY: number }) => {
    const r = el.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k };
  };

  const hit = (p: { x: number; y: number }) => visible().find((b) => inside(b, p));

  const isLocked = (c: Clip) => !!project.tracks.find((t) => t.id === c.trackId)?.locked;

  function begin(e: React.PointerEvent, mode: Mode, b: Box) {
    e.stopPropagation();
    e.preventDefault();
    if (isLocked(b.clip)) return;
    const c = b.clip;
    const rel = Math.max(0, Math.min(c.dur - 1, playhead - c.start));
    drag.current = {
      mode,
      clip: c,
      rel,
      start: toCanvas(e),
      box: b,
      base: {
        x: propAt(c, 'x', rel),
        y: propAt(c, 'y', rel),
        scale: propAt(c, 'scale', rel),
        rotation: propAt(c, 'rotation', rel),
        tx: c.text?.x ?? 0.5,
        ty: c.text?.y ?? 0.5,
        size: c.text?.size ?? 100,
        width: c.text?.width ?? 0.86,
      },
      moved: false,
    };
    el.current!.setPointerCapture(e.pointerId);
  }

  function onDown(e: React.PointerEvent) {
    if (e.button !== 0) return;
    const b = hit(toCanvas(e));
    if (!b) {
      set({ selection: [] });
      return;
    }
    if (e.shiftKey || e.ctrlKey) {
      const sel = get().selection;
      set({ selection: sel.includes(b.clip.id) ? sel.filter((i) => i !== b.clip.id) : [...sel, b.clip.id] });
      return;
    }
    set({ selection: [b.clip.id] });
    begin(e, 'move', b);
  }

  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    const p = toCanvas(e);
    if (!d) {
      setHoverId(hit(p)?.clip.id ?? null);
      return;
    }
    const dx = p.x - d.start.x;
    const dy = p.y - d.start.y;
    if (!d.moved && Math.hypot(dx, dy) * k < 3) return;
    d.moved = true;
    const c = d.clip;
    const { box: b, base } = d;

    if (d.mode === 'move') {
      // posición del centro con imán a las líneas centrales del lienzo
      let cx = b.cx + dx;
      let cy = b.cy + dy;
      const v = Math.abs(cx - W / 2) * k < SNAP_PX;
      const h = Math.abs(cy - H / 2) * k < SNAP_PX;
      if (v) cx = W / 2;
      if (h) cy = H / 2;
      setGuides({ v, h });
      const ddx = cx - b.cx;
      const ddy = cy - b.cy;
      if (c.kind === 'text' && !c.keyframes.x?.length && !c.keyframes.y?.length) {
        live(c, d.rel, {}, { x: round(base.tx + ddx / W, 4), y: round(base.ty + ddy / H, 4) });
      } else {
        live(c, d.rel, { x: Math.round(base.x + ddx), y: Math.round(base.y + ddy) });
      }
    } else if (d.mode === 'scale') {
      const r0 = Math.hypot(d.start.x - b.cx, d.start.y - b.cy);
      const r1 = Math.hypot(p.x - b.cx, p.y - b.cy);
      const ratio = Math.max(0.05, r1 / Math.max(1, r0));
      if (c.kind === 'text' && !c.keyframes.scale?.length) {
        live(c, d.rel, {}, { size: Math.max(8, Math.round(base.size * ratio)), width: round(Math.min(1, Math.max(0.1, base.width * ratio)), 3) });
      } else {
        live(c, d.rel, { scale: round(Math.max(0.05, base.scale * ratio), 3) });
      }
    } else if (d.mode === 'rotate') {
      const a0 = Math.atan2(d.start.y - b.cy, d.start.x - b.cx);
      const a1 = Math.atan2(p.y - b.cy, p.x - b.cx);
      let rot = base.rotation + ((a1 - a0) * 180) / Math.PI;
      if (e.shiftKey) rot = Math.round(rot / 15) * 15;
      else {
        const near = Math.round(rot / 45) * 45;
        if (Math.abs(rot - near) < 4) rot = near;
      }
      live(c, d.rel, { rotation: round(rot, 1) });
    } else {
      // ancho de la caja de texto: el borde arrastrado sigue al puntero (simétrico respecto al centro)
      const rad = (b.rot * Math.PI) / 180;
      const local = (p.x - b.cx) * Math.cos(rad) + (p.y - b.cy) * Math.sin(rad);
      const half = d.mode === 'width-r' ? local : -local;
      const s = Math.max(0.05, base.scale);
      live(c, d.rel, {}, { width: round(Math.min(1, Math.max(0.1, (2 * half) / (W * s))), 3) });
    }
  }

  function onUp() {
    const d = drag.current;
    drag.current = null;
    setGuides({ v: false, h: false });
    if (!d?.moved) return;
    commit(d.clip, d.rel, d.mode);
  }

  const selBoxes = visible().filter((b) => selection.includes(b.clip.id));
  const hoverBox = hoverId && !selection.includes(hoverId) ? visible().find((b) => b.clip.id === hoverId) : undefined;

  return (
    <div
      ref={el}
      className="canvas-editor"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={() => !drag.current && setHoverId(null)}
    >
      {guides.v && <div className="guide v" style={{ left: (W / 2) * k }} />}
      {guides.h && <div className="guide h" style={{ top: (H / 2) * k }} />}
      {hoverBox && <div className="cbox hover" style={boxStyle(hoverBox, k)} />}
      {selBoxes.map((b) => {
        const locked = isLocked(b.clip);
        const claude = b.clip.author === 'claude' && b.clip.pendingRun;
        return (
          <div key={b.clip.id} className={`cbox sel ${claude ? 'claude' : ''}`} style={boxStyle(b, k)} onPointerDown={(e) => begin(e, 'move', b)}>
            {!locked && selBoxes.length === 1 && (
              <>
                {(['nw', 'ne', 'sw', 'se'] as const).map((h) => (
                  <span key={h} className={`ch ${h}`} onPointerDown={(e) => begin(e, 'scale', b)} title="Escalar" />
                ))}
                {b.clip.kind === 'text' && (
                  <>
                    <span className="ch w" onPointerDown={(e) => begin(e, 'width-l', b)} title="Ancho de la caja" />
                    <span className="ch e" onPointerDown={(e) => begin(e, 'width-r', b)} title="Ancho de la caja" />
                  </>
                )}
                <span className="rot-stem" />
                <span className="ch rot" onPointerDown={(e) => begin(e, 'rotate', b)} title="Girar (Shift: de 15 en 15°)" />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

function boxStyle(b: Box, k: number): React.CSSProperties {
  return {
    left: (b.cx - b.w / 2) * k,
    top: (b.cy - b.h / 2) * k,
    width: b.w * k,
    height: b.h * k,
    transform: `rotate(${b.rot}deg)`,
  };
}

function inside(b: Box, p: { x: number; y: number }) {
  const rad = (-b.rot * Math.PI) / 180;
  const dx = p.x - b.cx;
  const dy = p.y - b.cy;
  const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
  return Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2;
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

// ---- cambios en vivo y confirmación (misma vía que los deslizadores del inspector) ----

function live(c: Clip, rel: number, vals: Partial<Record<TProp, number>>, text?: Record<string, number>) {
  const patch: any = {};
  for (const [prop, v] of Object.entries(vals) as [TProp, number][]) {
    const kfs = c.keyframes[prop];
    if (kfs?.length) {
      const at = kfs.find((x) => x.f === rel);
      const list = kfs.filter((x) => x.f !== rel).concat({ f: rel, v, ease: at?.ease ?? 'smooth' }).sort((a, b) => a.f - b.f);
      patch.keyframes = { ...c.keyframes, ...patch.keyframes, [prop]: list };
    } else {
      patch.transform = { ...patch.transform, [prop]: v };
    }
  }
  if (text) patch.text = text;
  set((s) => ({ preview: { ...s.preview, [c.id]: patch } }));
}

const LABEL: Record<Mode, string> = {
  move: 'Mover en el visor',
  scale: 'Escalar en el visor',
  rotate: 'Girar en el visor',
  'width-l': 'Ancho del texto',
  'width-r': 'Ancho del texto',
};

function commit(c: Clip, rel: number, mode: Mode) {
  const pv = get().preview?.[c.id];
  if (!pv) return;
  const ops: Op[] = [];
  const plain: any = {};
  if (pv.transform) plain.transform = pv.transform;
  if (pv.text) plain.text = pv.text;
  if (Object.keys(plain).length) ops.push({ op: 'updateClips', ids: [c.id], patch: plain });
  for (const [prop, list] of Object.entries(pv.keyframes ?? {}) as [TProp, { f: number; v: number; ease?: any }[]][]) {
    if (!c.keyframes[prop]?.length) continue;
    const k = list.find((x) => x.f === rel);
    if (k) ops.push({ op: 'setKeyframe', id: c.id, prop, f: rel, v: k.v, ease: k.ease });
  }
  if (ops.length) apply(ops, LABEL[mode]);
  else set({ preview: null });
}
