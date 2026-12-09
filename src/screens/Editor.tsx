import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { projectDuration } from '../../shared/ops';
import { api, apply, connect, get, player, redo, seek, set, toast, togglePlay, undo, useEditor } from '../state';
import { TopBar } from '../editor/TopBar';
import { Rail } from '../editor/Rail';
import { LeftPanel } from '../editor/LeftPanel';
import { Viewer } from '../editor/Viewer';
import { Inspector } from '../editor/Inspector';
import { ClaudePanel } from '../editor/ClaudePanel';
import { Timeline } from '../editor/Timeline';

export function Editor({ projectId }: { projectId: string }) {
  const project = useEditor((s) => s.project);
  const [tlH, setTlH] = useState(() => Number(localStorage.getItem('cadencia.tlH')) || 300);

  useEffect(() => {
    set({ project: null, history: null, claude: null, selection: [], range: null, playhead: 0, preview: null });
    const loadStatus = () => api.get('/api/status').then((status) => set({ status })).catch(() => set({ status: { claude: null, whisper: false } }));
    loadStatus();
    window.addEventListener('focus', loadStatus);
    const disconnect = connect(projectId);
    return () => {
      window.removeEventListener('focus', loadStatus);
      disconnect();
    };
  }, [projectId]);

  useShortcuts();

  if (!project) {
    return (
      <div style={{ height: '100%', display: 'grid', placeItems: 'center' }} className="muted">
        <Loader2 className="spin" />
      </div>
    );
  }

  return (
    <div className="editor" style={{ ['--tl-h' as any]: `${tlH}px` }}>
      <TopBar />
      <Rail />
      <LeftPanel />
      <Viewer />
      <Inspector />
      <ClaudePanel />
      <Timeline onResize={(h) => (setTlH(h), localStorage.setItem('cadencia.tlH', String(h)))} height={tlH} />
    </div>
  );
}

function isTyping(e: KeyboardEvent) {
  const el = e.target as HTMLElement;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
}

function useShortcuts() {
  const held = useRef(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        set((s) => ({ composerFocus: s.composerFocus + 1 }));
        return;
      }
      if (isTyping(e)) return;
      const s = get();
      const p = s.project;
      if (!p) return;
      const fps = p.fps;
      const k = e.key;
      const lower = k.toLowerCase();

      if (ctrl && lower === 'z') {
        e.preventDefault();
        (e.shiftKey ? redo : undo)();
      } else if (ctrl && lower === 'y') {
        e.preventDefault();
        redo();
      } else if (ctrl && lower === 'a') {
        e.preventDefault();
        set({ selection: p.clips.map((c) => c.id) });
      } else if (ctrl && lower === 'b') {
        e.preventDefault();
        splitHere();
      } else if (ctrl && (lower === 'c' || lower === 'x')) {
        const sel = p.clips.filter((c) => s.selection.includes(c.id));
        if (!sel.length) return;
        e.preventDefault();
        // portapapeles propio (sirve entre proyectos para textos; los clips de medios solo en el mismo proyecto)
        localStorage.setItem('cadencia.clipboard', JSON.stringify(sel));
        if (lower === 'x') apply({ op: 'deleteClips', ids: sel.map((c) => c.id), ripple: false }, `Cortar ${sel.length === 1 ? 'clip' : `${sel.length} clips`}`);
        else toast(sel.length === 1 ? 'Clip copiado' : `${sel.length} clips copiados`);
      } else if (ctrl && lower === 'v') {
        const raw = localStorage.getItem('cadencia.clipboard');
        if (!raw) return;
        e.preventDefault();
        apply({ op: 'pasteClips', clips: JSON.parse(raw), at: s.playhead, insert: true });
      } else if (ctrl && lower === 'd') {
        const sel = p.clips.filter((c) => s.selection.includes(c.id));
        if (!sel.length) return;
        e.preventDefault();
        // la copia va justo después del final de la selección
        apply({ op: 'pasteClips', clips: sel, at: Math.max(...sel.map((c) => c.start + c.dur)), insert: true }, 'Duplicar');
      } else if (ctrl) {
        return;
      } else if (k === ' ') {
        e.preventDefault();
        if (!held.current) togglePlay();
        held.current = true;
      } else if (lower === 'k') {
        player.ref?.pause();
      } else if (lower === 'l') {
        player.ref?.play();
      } else if (lower === 'j') {
        player.ref?.pause();
        seek(s.playhead - fps);
      } else if (k === 'ArrowLeft') {
        e.preventDefault();
        seek(s.playhead - (e.shiftKey ? fps : 1));
      } else if (k === 'ArrowRight') {
        e.preventDefault();
        seek(s.playhead + (e.shiftKey ? fps : 1));
      } else if (k === 'Home') {
        seek(0);
      } else if (k === 'End') {
        seek(projectDuration(p));
      } else if (lower === 'i') {
        const end = s.range && s.range.end > s.playhead ? s.range.end : Math.min(projectDuration(p), s.playhead + fps * 3);
        set({ range: { start: s.playhead, end } });
      } else if (lower === 'o') {
        const start = s.range && s.range.start < s.playhead ? s.range.start : Math.max(0, s.playhead - fps * 3);
        set({ range: { start, end: s.playhead } });
      } else if (lower === 's') {
        splitHere();
      } else if (k === 'Delete' || k === 'Backspace') {
        e.preventDefault();
        if (s.selection.length) apply({ op: 'deleteClips', ids: s.selection, ripple: e.shiftKey });
        else if (s.range) {
          apply({ op: 'deleteRanges', ranges: [s.range] });
          set({ range: null });
        }
      } else if (lower === 'n') {
        set({ snap: !s.snap });
      } else if (k === '+' || k === '=') {
        set({ pxPerSec: Math.min(400, s.pxPerSec * 1.25) });
      } else if (k === '-') {
        set({ pxPerSec: Math.max(4, s.pxPerSec / 1.25) });
      } else if (k === 'Escape') {
        set({ selection: [], range: null });
      } else if (lower === 'm') {
        apply({ op: 'addMarker', f: s.playhead, label: 'Marcador' });
      } else if (/^[1-9]$/.test(k) && p.multicam) {
        // multicámara: 1-9 cambia al ángulo en el cabezal (también mientras se reproduce)
        const trackId = p.multicam.trackIds[Number(k) - 1];
        if (trackId) apply({ op: 'multicamCut', f: s.playhead, trackId });
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === ' ') held.current = false;
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
    };
  }, []);
}

export function splitHere() {
  const s = get();
  const ids = s.selection.length ? s.selection : undefined;
  apply({ op: 'split', at: s.playhead, ids });
}
