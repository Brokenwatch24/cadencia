// Generación con ElevenLabs: voz en off, música y efectos de sonido. El audio se guarda en el proyecto
// (carpeta generated/), se importa como un medio más y se coloca en una pista libre.
import fs from 'node:fs';
import path from 'node:path';
import { clipEnd, uid } from '../shared/ops';
import type { MediaItem, Project } from '../shared/types';
import { projectDir } from './config';
import { getKey } from './connections';
import { importFiles } from './media';
import { store } from './store';

const BASE = 'https://api.elevenlabs.io';

export type GenKind = 'voice' | 'music' | 'sfx';
export interface GenRequest {
  kind: GenKind;
  /** texto a locutar o descripción del sonido / música */
  text: string;
  voiceId?: string;
  model?: string;
  /** duración deseada en segundos (música y efectos) */
  seconds?: number;
  /** fotograma del timeline donde colocarlo; null = solo importar */
  at?: number | null;
}

function key() {
  const k = getKey('elevenlabs');
  if (!k) throw new Error('Conecta tu llave de ElevenLabs en Generar → Conexiones');
  return k;
}

async function call(pathname: string, init: RequestInit & { json?: unknown } = {}, k = key()) {
  const r = await fetch(`${BASE}${pathname}`, {
    ...init,
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    headers: { 'xi-api-key': k, ...(init.json !== undefined ? { 'content-type': 'application/json' } : {}), ...(init.headers ?? {}) },
  });
  if (!r.ok) {
    let msg = `ElevenLabs respondió ${r.status}`;
    try {
      const j = await r.json();
      const d = j.detail ?? j;
      const status = d?.status ?? d?.code;
      if (r.status === 401) msg = status === 'missing_permissions' ? `A tu llave le falta un permiso: ${d.message ?? ''}` : 'La llave de ElevenLabs no es válida';
      else if (status === 'quota_exceeded') msg = 'No te quedan créditos de ElevenLabs para esto';
      else if (d?.message) msg = d.message;
      else if (typeof d === 'string') msg = d;
    } catch {
      /* respuesta sin JSON */
    }
    throw new Error(msg);
  }
  return r;
}

/** Comprueba una llave sin guardarla. */
export async function testKey(k: string) {
  await call('/v1/voices', {}, k);
}

export async function credits() {
  try {
    const j = await (await call('/v1/user/subscription')).json();
    return { used: j.character_count as number, limit: j.character_limit as number, tier: j.tier as string };
  } catch {
    return null; // llaves restringidas pueden no tener permiso de lectura de usuario
  }
}

export interface Voice {
  id: string;
  name: string;
  labels: string;
  preview?: string;
}
let voiceCache: { at: number; list: Voice[] } | null = null;
export async function voices(): Promise<Voice[]> {
  if (voiceCache && Date.now() - voiceCache.at < 10 * 60_000) return voiceCache.list;
  const j = await (await call('/v1/voices')).json();
  const list: Voice[] = (j.voices ?? []).map((v: any) => ({
    id: v.voice_id,
    name: v.name,
    labels: Object.values(v.labels ?? {}).filter(Boolean).join(' · '),
    preview: v.preview_url,
  }));
  voiceCache = { at: Date.now(), list };
  return list;
}

async function fetchAudio(req: GenRequest): Promise<Buffer> {
  const fmt = '?output_format=mp3_44100_192';
  if (req.kind === 'voice') {
    if (!req.text.trim()) throw new Error('Escribe el texto de la voz');
    const voiceId = req.voiceId || (await voices())[0]?.id;
    if (!voiceId) throw new Error('No hay voces en tu cuenta de ElevenLabs');
    const r = await call(`/v1/text-to-speech/${voiceId}${fmt}`, {
      method: 'POST',
      json: { text: req.text, model_id: req.model || 'eleven_multilingual_v2' },
    });
    return Buffer.from(await r.arrayBuffer());
  }
  if (req.kind === 'sfx') {
    const r = await call(`/v1/sound-generation${fmt}`, {
      method: 'POST',
      json: { text: req.text, ...(req.seconds ? { duration_seconds: Math.max(0.5, Math.min(22, req.seconds)) } : {}), prompt_influence: 0.5 },
    });
    return Buffer.from(await r.arrayBuffer());
  }
  const r = await call(`/v1/music${fmt}`, {
    method: 'POST',
    json: { prompt: req.text, music_length_ms: Math.round(Math.max(10, Math.min(300, req.seconds ?? 30)) * 1000) },
  });
  return Buffer.from(await r.arrayBuffer());
}

const TRACK_NAME: Record<GenKind, string> = { voice: 'Voz', music: 'Música', sfx: 'SFX' };

/** Pista de audio donde cabe [start, end): la del tipo si está libre; si no, una nueva. */
function freeTrack(p: Project, kind: GenKind, start: number, end: number): { id?: string; create?: string } {
  const name = TRACK_NAME[kind];
  const candidates = p.tracks.filter((t) => t.kind === 'audio' && t.name.toLowerCase().startsWith(name.toLowerCase()));
  for (const t of candidates) {
    const busy = p.clips.some((c) => c.trackId === t.id && c.start < end && clipEnd(c) > start);
    if (!busy) return { id: t.id };
  }
  return { create: candidates.length ? `${name} ${candidates.length + 1}` : name };
}

function waitReady(pid: string, mid: string, ms = 90_000): Promise<MediaItem> {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const m = store.get(pid).project.media.find((x) => x.id === mid);
      if (!m) return reject(new Error('El medio desapareció'));
      if (m.status === 'ready') return resolve(m);
      if (m.status === 'error') return reject(new Error(m.error ?? 'No se pudo procesar el audio'));
      if (Date.now() - t0 > ms) return reject(new Error('El audio tardó demasiado en procesarse'));
      setTimeout(tick, 250);
    };
    tick();
  });
}

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32)
    .toLowerCase() || 'audio';

export async function generate(pid: string, req: GenRequest, author: 'user' | 'claude' = 'user', runId?: string) {
  const audio = await fetchAudio(req);
  const dir = path.join(projectDir(pid), 'generated');
  fs.mkdirSync(dir, { recursive: true });
  const prefix = { voice: 'voz', music: 'musica', sfx: 'sfx' }[req.kind];
  const file = path.join(dir, `${prefix}-${slug(req.text)}-${uid(4)}.mp3`);
  fs.writeFileSync(file, audio);

  const [m] = await importFiles(pid, [file]);
  if (!m) throw new Error('No se pudo importar el audio generado');
  store.apply(pid, [{ op: 'updateMedia', id: m.id, patch: { gen: { kind: req.kind, prompt: req.text, voiceId: req.voiceId } } }], { author });
  const ready = await waitReady(pid, m.id);

  if (req.at == null) return { mediaId: m.id, clipId: undefined as string | undefined };
  const p = store.get(pid).project;
  const start = Math.max(0, Math.round(req.at));
  const end = start + Math.round(ready.duration * p.fps);
  const tr = freeTrack(p, req.kind, start, end);
  let trackId = tr.id;
  if (tr.create) {
    store.apply(pid, [{ op: 'addTrack', kind: 'audio', name: tr.create }], { author, runId });
    trackId = store.get(pid).project.tracks.filter((t) => t.name === tr.create).at(-1)!.id;
  }
  const before = new Set(store.get(pid).project.clips.map((c) => c.id));
  store.apply(pid, [{ op: 'addMediaClip', mediaId: m.id, trackId, start }], { author, runId }, `Generar ${TRACK_NAME[req.kind].toLowerCase()}`);
  const clip = store.get(pid).project.clips.find((c) => !before.has(c.id));
  return { mediaId: m.id, clipId: clip?.id };
}
