// Transcripción local con faster-whisper (GPU si hay). Es opcional:
// si no existe el entorno de Python (npm run setup:whisper), la app sigue funcionando sin transcripción.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Word } from '../shared/types';
import { ROOT } from './config';
import { run } from './media';

const pexec = promisify(execFile);
export const PY = path.join(ROOT, '.venv', 'Scripts', 'python.exe');
const SCRIPT = path.join(ROOT, 'server', 'whisper_worker.py');

// solo se recuerda el «sí»: si se instala con la app abierta, se detecta sin reiniciar
let available = false;
export async function whisperAvailable() {
  if (available) return true;
  if (!fs.existsSync(PY)) return false;
  try {
    await pexec(PY, ['-I', '-c', 'import faster_whisper']);
    available = true;
  } catch {
    /* todavía no */
  }
  return available;
}

// una transcripción a la vez (la GPU tiene 8 GB)
let queue: Promise<unknown> = Promise.resolve();

export function transcribe(src: string, workDir: string): Promise<Word[]> {
  const job = queue.then(async () => {
    const wav = path.join(workDir, 'audio16k.wav');
    const out = path.join(workDir, 'transcript.json');
    await run(['-y', '-i', src, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav]);
    await new Promise<void>((resolve, reject) => {
      const p = spawn(PY, ['-I', SCRIPT, wav, out], { windowsHide: true });
      let err = '';
      p.stderr.on('data', (d) => (err += d));
      p.on('error', reject);
      p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.trim().split('\n').slice(-3).join(' ')))));
    });
    fs.rmSync(wav, { force: true });
    return JSON.parse(fs.readFileSync(out, 'utf8')) as Word[];
  });
  queue = job.catch(() => undefined);
  return job;
}
