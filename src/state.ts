import { create } from 'zustand';
import type { PlayerRef } from '@remotion/player';
import type { Op } from '../shared/ops';
import type { ClaudeState, ExportJob, HistoryState, Project, Render3DJob, ServerEvent } from '../shared/types';

export type LeftTab = 'media' | 'transcript' | 'text' | 'styles' | 'generate' | 'audio' | 'effects' | 'color' | 'motion' | 'history';

export interface Toast {
  id: number;
  level: 'info' | 'error';
  text: string;
}

interface EditorState {
  project: Project | null;
  history: HistoryState | null;
  claude: ClaudeState | null;
  status: { claude: string | null; whisper: boolean } | null;
  selection: string[];
  range: { start: number; end: number } | null;
  playhead: number;
  playing: boolean;
  pxPerSec: number;
  snap: boolean;
  leftTab: LeftTab;
  toasts: Toast[];
  peaks: Record<string, number[]>;
  /** cambios locales mientras se arrastra un control (antes de confirmar) */
  preview: Record<string, any> | null;
  composerFocus: number;
  exports: ExportJob[];
  renders3d: Render3DJob[];
}

export const useEditor = create<EditorState>(() => ({
  project: null,
  history: null,
  claude: null,
  status: null,
  selection: [],
  range: null,
  playhead: 0,
  playing: false,
  pxPerSec: 40,
  snap: true,
  leftTab: 'media',
  toasts: [],
  peaks: {},
  preview: null,
  composerFocus: 0,
  exports: [],
  renders3d: [],
}));

export const set = useEditor.setState;
// acceso para los scripts de capturas y pruebas automáticas (scripts/capturas.cjs)
(window as unknown as { __cadencia: unknown }).__cadencia = { useEditor, seek: (f: number) => seek(f) };
export const get = useEditor.getState;

// ---------------- API ----------------

async function req<T = any>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
  return j as T;
}

export const api = {
  get: <T = any>(url: string) => req<T>('GET', url),
  post: <T = any>(url: string, body?: unknown) => req<T>('POST', url, body ?? {}),
  del: <T = any>(url: string) => req<T>('DELETE', url),
  put: <T = any>(url: string, body?: unknown) => req<T>('PUT', url, body ?? {}),
};

const pid = () => get().project!.id;

/** Envía operaciones al servidor (fuente de verdad); el resultado llega por WebSocket. */
export async function apply(ops: Op | Op[], label?: string) {
  try {
    await api.post(`/api/projects/${pid()}/ops`, { ops: Array.isArray(ops) ? ops : [ops], label });
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), 'error');
  } finally {
    set({ preview: null });
  }
}

export const undo = () => api.post(`/api/projects/${pid()}/undo`);
export const redo = () => api.post(`/api/projects/${pid()}/redo`);

let toastSeq = 1;
export function toast(text: string, level: Toast['level'] = 'info') {
  const id = toastSeq++;
  set((s) => ({ toasts: [...s.toasts, { id, level, text }] }));
  setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), level === 'error' ? 7000 : 3500);
}

// ---------------- conexión en vivo ----------------

let ws: WebSocket | null = null;
export function connect(projectId: string) {
  ws?.close();
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?project=${projectId}`;
  const sock = new WebSocket(url);
  ws = sock;
  sock.onmessage = (m) => {
    const e: ServerEvent = JSON.parse(m.data);
    if (e.type === 'project') {
      const ids = new Set(e.project.clips.map((c) => c.id));
      set((s) => ({ project: e.project, history: e.history, selection: s.selection.filter((id) => ids.has(id)) }));
      loadPeaks(e.project);
    } else if (e.type === 'claude') set({ claude: e.claude });
    else if (e.type === 'export') set({ exports: e.jobs });
    else if (e.type === 'render3d') set({ renders3d: e.jobs });
    else if (e.type === 'toast') toast(e.text, e.level);
  };
  sock.onclose = () => {
    if (ws === sock) setTimeout(() => ws === sock && connect(projectId), 1500);
  };
  return () => {
    if (ws === sock) ws = null;
    sock.close();
  };
}

const peaksLoading = new Set<string>();
function loadPeaks(p: Project) {
  for (const m of p.media) {
    if (!m.peaksUrl || get().peaks[m.id] || peaksLoading.has(m.id)) continue;
    peaksLoading.add(m.id);
    fetch(m.peaksUrl)
      .then((r) => r.json())
      .then((arr: number[]) => set((s) => ({ peaks: { ...s.peaks, [m.id]: arr } })))
      .finally(() => peaksLoading.delete(m.id));
  }
}

// ---------------- reproductor ----------------

export const player: { ref: PlayerRef | null } = { ref: null };

export function seek(frame: number) {
  const p = get().project;
  if (!p) return;
  const max = Math.max(0, p.clips.reduce((m, c) => Math.max(m, c.start + c.dur), 0) - 1);
  const f = Math.max(0, Math.min(Math.round(frame), max));
  player.ref?.seekTo(f);
  set({ playhead: f });
}

export function togglePlay() {
  player.ref?.toggle();
}
