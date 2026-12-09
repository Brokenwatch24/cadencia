// LUTs .cube: biblioteca local y copias de los medios con el LUT horneado (proxy para el visor,
// intermedio de edición para exportar hasta 1080p y versión completa bajo demanda para 4K).
import fs from 'node:fs';
import path from 'node:path';
import type { MediaItem } from '../shared/types';
import { WORKSPACE, fileUrl, mediaDir } from './config';
import { hasNvenc, run } from './media';
import { store } from './store';

export const LUTS_DIR = path.join(WORKSPACE, 'luts');

const safe = (n: string) => n.replace(/[^\w\-. ()áéíóúñÁÉÍÓÚÑ]/g, '_').replace(/\.cube$/i, '');

export function listLuts() {
  if (!fs.existsSync(LUTS_DIR)) return [];
  return fs
    .readdirSync(LUTS_DIR)
    .filter((f) => f.toLowerCase().endsWith('.cube'))
    .map((f) => f.replace(/\.cube$/i, ''))
    .sort();
}

/** Guarda un .cube subido por el usuario después de comprobar que tiene una tabla 3D. */
export function saveLut(name: string, content: string) {
  if (!/LUT_3D_SIZE\s+\d+/i.test(content)) throw new Error('No parece un LUT 3D (.cube con LUT_3D_SIZE)');
  if (content.length > 40 * 1024 * 1024) throw new Error('El LUT es demasiado grande');
  fs.mkdirSync(LUTS_DIR, { recursive: true });
  const n = safe(name) || 'LUT';
  fs.writeFileSync(path.join(LUTS_DIR, `${n}.cube`), content);
  return n;
}

export function removeLut(name: string) {
  fs.rmSync(path.join(LUTS_DIR, `${safe(name)}.cube`), { force: true });
}

/** Ruta escapada para filtros de FFmpeg en Windows (D\:/…). */
export const filterPath = (p: string) => `'${p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'")}'`;

const update = (pid: string, id: string, patch: Partial<MediaItem>) => store.apply(pid, [{ op: 'updateMedia', id, patch }], { author: 'user' });

async function encodeArgs(cq: number) {
  return (await hasNvenc())
    ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', String(cq), '-b:v', '0']
    : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(cq - 1)];
}

export function graded(pid: string, m: MediaItem, which: 'proxy' | 'edit' | 'full') {
  return path.join(mediaDir(pid, m.id), `${which}_lut.mp4`);
}

async function bake(pid: string, m: MediaItem, which: 'proxy' | 'edit' | 'full') {
  const cube = path.join(mediaDir(pid, m.id), 'look.cube');
  const out = graded(pid, m, which);
  const tmp = out + '.tmp.mp4';
  const landscape = m.width >= m.height;
  const short = Math.min(m.width, m.height);
  const target = which === 'proxy' ? 720 : which === 'edit' ? 1080 : short;
  const scale = short > target ? (landscape ? `scale=-2:${target}:flags=lanczos,` : `scale=${target}:-2:flags=lanczos,`) : '';
  const gop = which === 'proxy' ? ['-r', '30', '-g', '15'] : ['-g', '6', '-bf', '0'];
  await run([
    '-y', '-i', m.path,
    '-vf', `${scale}lut3d=file=${filterPath(cube)}:interp=tetrahedral,format=yuv420p`,
    ...(await encodeArgs(which === 'proxy' ? 27 : 18)),
    ...gop,
    '-c:a', 'aac', '-b:a', which === 'proxy' ? '128k' : '192k', '-movflags', '+faststart', tmp,
  ]);
  fs.renameSync(tmp, out);
}

/** Aplica (o quita, con name=null) un LUT a un medio de video. */
export async function applyLut(pid: string, mid: string, name: string | null) {
  const m = store.get(pid).project.media.find((x) => x.id === mid);
  if (!m || m.kind !== 'video') throw new Error('Solo se puede aplicar un LUT a un video');
  const dir = mediaDir(pid, mid);
  for (const w of ['proxy', 'edit', 'full'] as const) fs.rmSync(graded(pid, m, w), { force: true });
  if (!name) {
    fs.rmSync(path.join(dir, 'look.cube'), { force: true });
    update(pid, mid, { lut: undefined, proxyUrl: fileUrl(pid, 'media', mid, 'proxy.mp4') });
    void import('./background').then((b) => b.refreshBg(pid, mid)).catch(() => undefined);
    return;
  }
  const src = path.join(LUTS_DIR, `${safe(name)}.cube`);
  if (!fs.existsSync(src)) throw new Error('LUT no encontrado');
  fs.copyFileSync(src, path.join(dir, 'look.cube'));
  update(pid, mid, { lut: { name, status: 'processing' } });
  try {
    await bake(pid, m, 'proxy');
    update(pid, mid, { proxyUrl: `${fileUrl(pid, 'media', mid, 'proxy_lut.mp4')}?v=${Date.now().toString(36)}` });
    await bake(pid, m, 'edit');
    update(pid, mid, { lut: { name, status: 'ready' } });
    // el fondo con IA se hornea sobre la imagen graduada: hay que rehacerlo
    void import('./background').then((b) => b.refreshBg(pid, mid)).catch(() => undefined);
  } catch (e) {
    update(pid, mid, { lut: { name, status: 'error', error: e instanceof Error ? e.message : String(e) }, proxyUrl: fileUrl(pid, 'media', mid, 'proxy.mp4') });
    throw e;
  }
}

/** Archivo que debe servirse como fuente (con LUT si lo hay). */
export function gradedSource(pid: string, m: MediaItem, quality: 'edit' | 'original'): string | null {
  if (m.lut?.status !== 'ready') return null;
  const f = graded(pid, m, quality === 'edit' ? 'edit' : 'full');
  return fs.existsSync(f) ? f : null;
}

/** Para exportar en 4K: versión a resolución completa con el LUT (se crea una vez). */
export async function ensureFullLut(pid: string, m: MediaItem) {
  if (m.lut?.status !== 'ready' || fs.existsSync(graded(pid, m, 'full'))) return;
  await bake(pid, m, 'full');
}
