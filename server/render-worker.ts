// Proceso aparte que renderiza una exportación con Remotion.
// Uso: node tsx/cli.mjs server/render-worker.ts <job.json>
// Escribe en stdout líneas «PROGRESS 0.42», «STAGE rendering», «DONE» o «ERROR mensaje».
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { ensureBrowser, renderMedia, selectComposition } from '@remotion/renderer';

interface Job {
  inputProps: Record<string, unknown>;
  output: string;
  crf: number;
  frameRange?: [number, number];
  root: string;
  bundleDir: string;
}

const job: Job = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const say = (s: string) => process.stdout.write(s + '\n');

/** Reutiliza el bundle si no cambiaron los archivos de la composición. */
async function getBundle() {
  const files = [path.join(job.root, 'src', 'remotion'), path.join(job.root, 'shared')].flatMap((d) =>
    fs.readdirSync(d).map((f) => path.join(d, f)),
  );
  const stamp = files.map((f) => `${f}:${fs.statSync(f).mtimeMs}`).join('|');
  const stampFile = path.join(job.bundleDir, '.stamp');
  if (fs.existsSync(path.join(job.bundleDir, 'index.html')) && fs.existsSync(stampFile) && fs.readFileSync(stampFile, 'utf8') === stamp) {
    return job.bundleDir;
  }
  fs.rmSync(job.bundleDir, { recursive: true, force: true });
  const out = await bundle({ entryPoint: path.join(job.root, 'src', 'remotion', 'index.tsx'), outDir: job.bundleDir });
  fs.writeFileSync(stampFile, stamp);
  return out;
}

try {
  say('STAGE Empaquetando la composición…');
  await ensureBrowser();
  const serveUrl = await getBundle();
  const composition = await selectComposition({ serveUrl, id: 'Main', inputProps: job.inputProps, timeoutInMilliseconds: 120000, chromiumOptions: { gl: 'angle' } });
  say('STAGE rendering');
  let last = -1;
  let muxing = false;
  await renderMedia({
    composition,
    serveUrl,
    codec: 'h264',
    audioCodec: 'aac',
    outputLocation: job.output,
    inputProps: job.inputProps,
    crf: job.crf,
    imageFormat: 'jpeg',
    jpegQuality: 92,
    concurrency: (job as any).concurrency ?? Math.max(2, Math.min(8, Math.floor(os.cpus().length / 2))),
    frameRange: job.frameRange,
    // dibujar con la GPU (filtros de color, desenfoque, decodificación WebCodecs)
    chromiumOptions: { gl: (process.env.CADENCIA_GL as 'angle' | undefined) ?? 'angle' },
    // el decodificador de video corre aparte de Chrome: más hilos = menos espera por fotograma
    offthreadVideoThreads: Math.max(2, Math.min(8, os.cpus().length - 2)),
    timeoutInMilliseconds: 120000,
    logLevel: (process.env.CADENCIA_RENDER_LOG as 'verbose' | undefined) ?? 'warn',
    onProgress: ({ progress, stitchStage }) => {
      const p = Math.floor(progress * 100);
      if (p !== last) {
        last = p;
        say(`PROGRESS ${progress.toFixed(3)}`);
      }
      if (stitchStage === 'muxing' && !muxing) {
        muxing = true;
        say('STAGE Uniendo imagen y sonido…');
      }
    },
  });
  say('DONE');
  process.exit(0);
} catch (e) {
  say(`ERROR ${(e instanceof Error ? e.message : String(e)).replace(/\s+/g, ' ').slice(0, 500)}`);
  process.exit(1);
}
