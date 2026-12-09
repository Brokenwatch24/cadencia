// Exportación final: se renderiza en un proceso aparte (server/render-worker.ts) con los archivos ORIGINALES.
// Así el servidor sigue atendiendo (el render lee los originales desde él) y un reinicio no corta el trabajo a medias.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { uid } from '../shared/ops';
import type { ExportJob, Project } from '../shared/types';
import { ensureEditFile } from './media';
import { ensureFullLut } from './luts';
import { ensureFullBg } from './background';
import { API_BASE, ROOT, WORKSPACE } from './config';
import { store } from './store';

export const EXPORT_DIR = process.env.CADENCIA_EXPORTS ?? path.join(os.homedir(), 'Videos', 'Cadencia');

const jobs = new Map<string, ExportJob[]>();
const procs = new Map<string, ChildProcess>();

export function listJobs(pid: string) {
  return jobs.get(pid) ?? [];
}

function emit(pid: string) {
  store.emit(pid, { type: 'export', jobs: listJobs(pid) });
}

export interface ExportOptions {
  scale: number;
  quality: 'normal' | 'alta';
  name?: string;
  range?: { start: number; end: number };
}

export function startExport(pid: string, opts: ExportOptions) {
  const { project } = store.get(pid);
  if (!project.clips.length) throw new Error('El timeline está vacío');
  if (project.media.some((m) => m.status === 'processing')) throw new Error('Espera a que terminen de procesarse los medios');
  if (listJobs(pid).some((j) => j.status === 'bundling' || j.status === 'rendering')) throw new Error('Ya hay una exportación en curso');
  fs.mkdirSync(EXPORT_DIR, { recursive: true });
  const safe = (opts.name || project.name).replace(/[<>:"/\\|?*]+/g, '_').trim() || 'cadencia';
  let file = path.join(EXPORT_DIR, `${safe}.mp4`);
  for (let i = 2; fs.existsSync(file); i++) file = path.join(EXPORT_DIR, `${safe} (${i}).mp4`);

  const job: ExportJob = { id: uid(), status: 'bundling', stage: 'Preparando…', progress: 0, file, startedAt: Date.now() };
  jobs.set(pid, [...listJobs(pid), job]);
  emit(pid);
  void launch(pid, project, job, opts).catch((e) => {
    job.status = 'error';
    job.error = e instanceof Error ? e.message : String(e);
    emit(pid);
  });
  return job;
}

async function launch(pid: string, project: Project, job: ExportJob, opts: ExportOptions) {
  const file = job.file;
  // hasta 1080p se usan intermedios de edición (rápidos); en 4K, los originales
  const useEdit = opts.scale <= 1.001;
  if (useEdit) {
    const used = new Set(project.clips.map((c) => c.mediaId));
    const videos = project.media.filter((m) => m.kind === 'video' && used.has(m.id));
    for (const [i, m] of videos.entries()) {
      if (job.status === 'cancelled') return;
      job.stage = `Preparando medios ${i + 1}/${videos.length}`;
      emit(pid);
      await ensureEditFile(pid, m);
    }
  } else {
    // 4K con LUT: versión completa graduada (una sola vez)
    const used = new Set(project.clips.map((c) => c.mediaId));
    const graded = project.media.filter((m) => m.kind === 'video' && used.has(m.id) && m.lut?.status === 'ready');
    for (const [i, m] of graded.entries()) {
      if (job.status === 'cancelled') return;
      job.stage = `Aplicando LUT a resolución completa ${i + 1}/${graded.length}`;
      emit(pid);
      await ensureFullLut(pid, m);
    }
    // 4K con fondo con IA: versión completa (una sola vez)
    const withBg = project.media.filter((m) => m.kind === 'video' && used.has(m.id) && m.bg?.status === 'ready');
    for (const [i, m] of withBg.entries()) {
      if (job.status === 'cancelled') return;
      job.stage = `Fondo con IA a resolución completa ${i + 1}/${withBg.length}`;
      emit(pid);
      await ensureFullBg(pid, m);
    }
  }
  if (job.status === 'cancelled') return;
  job.stage = 'Empaquetando la composición…';
  emit(pid);

  const jobFile = path.join(WORKSPACE, `export-${job.id}.json`);
  fs.writeFileSync(
    jobFile,
    JSON.stringify({
      // copia congelada del proyecto en el momento de exportar
      inputProps: { project, sourceBase: API_BASE, scale: opts.scale, sourceQuality: useEdit ? 'edit' : 'original' },
      output: file,
      crf: opts.quality === 'alta' ? 16 : 20,
      frameRange: opts.range ? [opts.range.start, Math.max(opts.range.start, opts.range.end - 1)] : undefined,
      root: ROOT,
      bundleDir: path.join(WORKSPACE, '.remotion-bundle'),
    }),
  );

  const tsxCli = path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const proc = spawn(process.execPath, [tsxCli, path.join(ROOT, 'server', 'render-worker.ts'), jobFile], { cwd: ROOT, windowsHide: true });
  procs.set(job.id, proc);
  let buf = '';
  let lastEmit = 0;
  proc.stdout!.on('data', (d) => {
    buf += d;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop()!;
    for (const line of lines) {
      if (line.startsWith('PROGRESS ')) {
        job.progress = Number(line.slice(9));
        if (Date.now() - lastEmit < 400) continue;
        lastEmit = Date.now();
      } else if (line === 'STAGE rendering') {
        job.status = 'rendering';
        job.stage = 'Renderizando';
      } else if (line.startsWith('STAGE ')) job.stage = line.slice(6);
      else if (line === 'DONE') {
        job.status = 'done';
        job.progress = 1;
        job.endedAt = Date.now();
      } else if (line.startsWith('ERROR ')) {
        job.status = 'error';
        job.error = line.slice(6);
      } else continue;
      emit(pid);
    }
  });
  let stderr = '';
  proc.stderr!.on('data', (d) => (stderr = (stderr + d).slice(-2000)));
  proc.on('close', (code) => {
    procs.delete(job.id);
    fs.rmSync(jobFile, { force: true });
    if (job.status === 'bundling' || job.status === 'rendering') {
      job.status = code === 0 ? 'done' : 'error';
      if (code !== 0) job.error = stderr.trim().split('\n').slice(-2).join(' ') || `El render terminó con código ${code}`;
    }
    if (job.status !== 'done') fs.rmSync(file, { force: true });
    emit(pid);
  });

}


export function cancelExport(pid: string, jobId: string) {
  const job = listJobs(pid).find((j) => j.id === jobId);
  if (!job) return;
  const p = procs.get(jobId);
  if (p?.pid) {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true });
    else p.kill();
  }
  job.status = 'cancelled';
  emit(pid);
}
