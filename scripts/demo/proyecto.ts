// Monta el proyecto de demostración por la API (como lo haría la interfaz) a partir de los medios de
// `crear-medios.mjs`. Lo usa `scripts/capturas.cjs`; también sirve para probar Cadencia de punta a punta.
// Uso: node --import tsx scripts/demo/proyecto.ts <carpeta-medios> [puerto] [--claude]
import path from 'node:path';
import { GRADE_PRESETS } from '../../shared/grade';
import type { Op } from '../../shared/ops';
import { RAMP_PRESETS } from '../../shared/ramp';
import { STICKER_TEXT, TEMPLATES } from '../../shared/templates';
import type { Project } from '../../shared/types';

const dir = path.resolve(process.argv[2] ?? 'demo-medios');
const API = `http://127.0.0.1:${process.argv[3] ?? 4717}`;
const withClaude = process.argv.includes('--claude');

async function call(method: string, url: string, body?: unknown) {
  const r = await fetch(API + url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (!r.ok) throw new Error(`${url}: ${j.error ?? r.status}`);
  return j;
}
const post = (url: string, body?: unknown) => call('POST', url, body ?? {});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const existing = (await call('GET', '/api/projects')) as { id: string; name: string }[];
for (const p of existing.filter((x) => x.name === 'Mi primer reel')) await call('DELETE', `/api/projects/${p.id}`);
// otros proyectos de ejemplo para que el inicio no se vea vacío
for (const [name, aspect] of [
  ['Receta en 60 segundos', '9:16'],
  ['Entrevista · episodio 12', '16:9'],
] as const)
  if (!existing.some((x) => x.name === name)) await post('/api/projects', { name, aspect });

const { id } = await post('/api/projects', { name: 'Mi primer reel', aspect: '9:16' });
const P = (): Promise<Project> => call('GET', `/api/projects/${id}`).then((r) => r.project);
const ops = (o: Op[], label?: string) => post(`/api/projects/${id}/ops`, { ops: o, label });

const files = ['presentador.mp4', 'fractal.mp4', 'atardecer.mp4', 'celulas.mp4', 'oceano.mp4', 'ritmo.m4a'].map((f) => path.join(dir, f));
await post(`/api/projects/${id}/import`, { paths: files });
// espera a que todo esté procesado y la voz transcrita
for (let i = 0; ; i++) {
  const p = await P();
  const voice = p.media.find((m) => m.name.startsWith('presentador'));
  if (p.media.every((m) => m.status === 'ready') && voice && voice.transcriptStatus !== 'processing' && voice.transcriptStatus !== 'none') break;
  if (i > 600) throw new Error('Los medios no terminaron de procesarse');
  await sleep(500);
}
let p = await P();
const med = (n: string) => p.media.find((m) => m.name.startsWith(n))!;
const fps = p.fps;

await ops([{ op: 'addMediaClip', mediaId: med('presentador').id, start: 0 }]);
await ops([{ op: 'addTrack', kind: 'video', name: 'B-roll' }]);
await ops([{ op: 'addTrack', kind: 'audio', name: 'Música' }]);
p = await P();
const broll = p.tracks.find((t) => t.name === 'B-roll')!.id;
const music = p.tracks.find((t) => t.name === 'Música')!.id;
await ops([
  { op: 'addMediaClip', mediaId: med('atardecer').id, trackId: broll, start: Math.round(3.2 * fps), sourceIn: 0, sourceOut: 2.6 },
  { op: 'addMediaClip', mediaId: med('fractal').id, trackId: broll, start: Math.round(7.2 * fps), sourceIn: 0, sourceOut: 3 },
  { op: 'addMediaClip', mediaId: med('ritmo').id, trackId: music, start: 0 },
]);
p = await P();
const main = p.clips.find((c) => c.mediaId === med('presentador').id)!;
const fr = p.clips.find((c) => c.mediaId === med('fractal').id)!;
const mus = p.clips.find((c) => c.mediaId === med('ritmo').id)!;
const end = main.start + main.dur;
await ops([
  { op: 'trimClip', id: mus.id, end },
  { op: 'updateClips', ids: [mus.id], patch: { volume: 0.35 } },
  { op: 'updateClips', ids: [main.id], patch: { grade: GRADE_PRESETS[0].g } },
  { op: 'setTransition', id: fr.id, transition: { kind: 'zoom', dur: 10 } },
]);
const tpl = TEMPLATES.find((t) => t.id === 'impacto')!;
await ops([{ op: 'addTemplate', start: 0, name: tpl.n, items: tpl.items.map((it) => ({ ...it, text: { ...it.text, content: 'EDITA HABLANDO' } })) }]);
await ops([{ op: 'addText', start: Math.round(10.5 * fps), dur: Math.round(3 * fps), text: STICKER_TEXT('🔥', 'wiggle') }]);
await post(`/api/projects/${id}/captions`, { maxWords: 3 }).catch((e) => console.warn('Sin subtítulos:', e.message));
const heroe = RAMP_PRESETS[0];
await post(`/api/projects/${id}/clips/${fr.id}/ramp`, { preset: heroe.n, points: heroe.points, audio: false });

if (withClaude) {
  await post(`/api/projects/${id}/claude`, { text: 'Haz un zoom suave sobre el presentador cuando dice «subtítulos animados» y añade un título corto al final que diga «Pruébalo gratis».' });
  for (let i = 0; i < 400; i++) {
    await sleep(1500);
    const r = await call('GET', `/api/projects/${id}`);
    if (!r.claude?.runs?.some((x: { status: string }) => x.status === 'running')) break;
  }
}
console.log(JSON.stringify({ id }));
