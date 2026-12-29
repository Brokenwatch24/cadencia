// Servidor local de Cadencia: API del proyecto, archivos de medios, WebSocket en vivo y puente con Claude.
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import type { Op } from '../shared/ops';
import type { Aspect, ServerEvent } from '../shared/types';
import { claudeVersion, isRunning, resetSession, resolveRun, startRun, stopRun } from './claude';
import { PORT, PROJECTS_DIR, ROOT, mediaDir, projectDir, dataDir } from './config';
import { findSilences, frameAt, importFiles, transcribeMissing } from './media';
import { pickFiles } from './picker';
import { blenderStatus, cancelRender, findBlender, findModels, getRender, listRenders, MODEL_FILTER, startRender } from './blender';
import { systemFonts } from './fonts';
import { connectionInfo, setKey } from './connections';
import { applyLut, gradedSource, listLuts, removeLut, saveLut } from './luts';
import { applyBg, bgAvailable, bgSource } from './background';
import { followClip, followMask, rampClip, removeRamp, stabilize, unfollowClip, unfollowMask, unstabilize } from './motion';
import { autoCuts, syncClips } from './multicam';
import { credits, generate, testKey, voices } from './generate';
import { analyzeBeats, analyzeMissing, cleanVoice } from './audio';
import { duckOps, isMusicClip, normalizeOps, speechSpans } from '../shared/audio';
import { adoptStyle, applyStyle, getStyle, listStyles, publishStyle, removeStyle, saveStyle } from './styles';
import { getSettings, setSettings } from './settings';
import { publishOnline, refreshOnline, repoOf } from './community';
import { captionChunks, styleFromProject } from '../shared/styles';
import { uid } from '../shared/ops';
import { cancelExport, EXPORT_DIR, listJobs, startExport } from './export';
import { spawn } from 'node:child_process';
import { store } from './store';
import { buildEpisode, createSeries, episodes, getSeries, listSeries, newEpisode, removeSeries, updateSeries } from './series';
import { cleanupStaleVariants, discardVariants, pickVariant, startVariants } from './variants';
import { whisperAvailable } from './transcribe';

const app = express();
// solo la propia interfaz (servida desde 127.0.0.1/localhost) puede cambiar cosas: una web cualquiera abierta
// en el navegador no puede mandar órdenes a la API local
app.use((req, res, next) => {
  const origin = req.get('origin');
  if (origin && req.method !== 'GET' && req.method !== 'HEAD' && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) {
    res.status(403).json({ error: 'Origen no permitido' });
    return;
  }
  next();
});
app.use(express.json({ limit: '20mb' }));

const wrap =
  (fn: (req: Request, res: Response) => unknown) =>
  (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve(fn(req, res)).catch(next);

const pid = (req: Request) => String(req.params.id);

app.get(
  '/api/status',
  wrap(async (_req, res) => {
    res.json({ claude: await claudeVersion(), whisper: await whisperAvailable() });
  }),
);

app.get('/api/projects', (_req, res) => res.json(store.list()));

app.post('/api/projects', (req, res) => {
  const p = store.create(String(req.body.name || 'Proyecto sin nombre'), (req.body.aspect as Aspect) ?? '9:16');
  res.json(p);
});

app.delete('/api/projects/:id', (req, res) => {
  // sus opciones de Claude en preparación también se borran
  if (store.exists(pid(req))) for (const s of store.claude(pid(req)).variantSets ?? []) if (s.status === 'running' || s.status === 'ready') discardVariants(pid(req), s.id);
  if (isRunning(pid(req))) stopRun(pid(req));
  store.remove(pid(req));
  res.json({ ok: true });
});

// ---- series ----
app.get('/api/series', (_req, res) => res.json(listSeries()));
app.post('/api/series', (req, res) => res.json(createSeries(req.body ?? {})));
app.get('/api/series/:sid', (req, res) => res.json({ series: getSeries(String(req.params.sid)), episodes: episodes(String(req.params.sid)) }));
app.put('/api/series/:sid', (req, res) => res.json(updateSeries(String(req.params.sid), req.body ?? {})));
app.delete('/api/series/:sid', (req, res) => {
  removeSeries(String(req.params.sid));
  res.json({ ok: true });
});
app.post(
  '/api/series/:sid/episodes',
  wrap(async (req, res) => {
    const b = req.body ?? {};
    const id = await newEpisode(String(req.params.sid), String(b.topic ?? ''), String(b.notes ?? ''), b.options !== undefined ? Number(b.options) : undefined, !!b.build);
    res.json({ id });
  }),
);
app.post(
  '/api/projects/:id/series/build',
  wrap(async (req, res) => {
    await buildEpisode(pid(req), Number(req.body?.options ?? 1));
    res.json({ ok: true });
  }),
);

app.get('/api/projects/:id', (req, res) => {
  const l = store.get(pid(req));
  res.json({ project: l.project, history: { entries: l.entries, index: l.index }, claude: l.claude });
});

app.post('/api/projects/:id/ops', (req, res) => {
  const ops = req.body.ops as Op[];
  if (!Array.isArray(ops) || !ops.length) throw new Error('Faltan operaciones');
  const author = req.body.author === 'claude' ? 'claude' : 'user';
  const { labels } = store.apply(pid(req), ops, { author, runId: req.body.runId }, req.body.label);
  res.json({ ok: true, labels });
});

app.post('/api/projects/:id/undo', (req, res) => {
  store.undo(pid(req));
  res.json({ ok: true });
});
app.post('/api/projects/:id/redo', (req, res) => {
  store.redo(pid(req));
  res.json({ ok: true });
});
app.post('/api/projects/:id/history/:entry', (req, res) => {
  store.jump(pid(req), Number(req.params.entry));
  res.json({ ok: true });
});

app.post(
  '/api/projects/:id/import',
  wrap(async (req, res) => {
    const paths: string[] = req.body.paths ?? [];
    res.json(await importFiles(pid(req), paths));
  }),
);

app.post(
  '/api/projects/:id/pick',
  wrap(async (req, res) => {
    const files = await pickFiles();
    res.json(files.length ? await importFiles(pid(req), files) : []);
  }),
);

// Subida por arrastrar y soltar (el navegador no expone la ruta original): se guarda en la carpeta del proyecto.
app.put(
  '/api/projects/:id/upload',
  wrap(async (req, res) => {
    const name = path.basename(String(req.query.name ?? 'archivo')).replace(/[<>:"/\\|?*]/g, '_');
    const dir = path.join(dataDir(pid(req)), 'uploads');
    fs.mkdirSync(dir, { recursive: true });
    let dest = path.join(dir, name);
    if (fs.existsSync(dest)) dest = path.join(dir, `${Date.now()}-${name}`);
    await new Promise<void>((resolve, reject) => {
      const ws = fs.createWriteStream(dest);
      req.pipe(ws);
      ws.on('finish', resolve);
      ws.on('error', reject);
      req.on('error', reject);
    });
    res.json(await importFiles(pid(req), [dest]));
  }),
);

app.get(
  '/api/projects/:id/frame',
  wrap(async (req, res) => {
    const { project } = store.get(pid(req));
    res.json({ image: await frameAt(project, Number(req.query.f ?? 0), Number(req.query.h ?? 360)) });
  }),
);

app.get('/api/projects/:id/silences', (req, res) => {
  const { project } = store.get(pid(req));
  const q = req.query;
  res.json({
    ranges: findSilences(project, {
      minDur: Number(q.minDur ?? 0.5),
      thresholdDb: Number(q.thresholdDb ?? -38),
      padding: Number(q.padding ?? 0.1),
      start: q.start !== undefined ? Number(q.start) : undefined,
      end: q.end !== undefined ? Number(q.end) : undefined,
    }),
  });
});

app.post(
  '/api/projects/:id/claude',
  wrap(async (req, res) => {
    const run = await startRun(pid(req), String(req.body.text ?? ''), req.body.range);
    res.json(run);
  }),
);
app.post(
  '/api/projects/:id/claude/variants',
  wrap(async (req, res) => {
    res.json(await startVariants(pid(req), String(req.body.text ?? ''), req.body.range, Number(req.body.n ?? 2)));
  }),
);
app.post('/api/projects/:id/claude/variants/:sid/pick', (req, res) => {
  pickVariant(pid(req), String(req.params.sid), Number(req.body.index));
  res.json({ ok: true });
});
app.post('/api/projects/:id/claude/variants/:sid/discard', (req, res) => {
  discardVariants(pid(req), String(req.params.sid));
  res.json({ ok: true });
});
app.post('/api/projects/:id/claude/stop', (req, res) => {
  stopRun(pid(req));
  res.json({ ok: true });
});
app.post('/api/projects/:id/claude/resolve', (req, res) => {
  if (isRunning(pid(req))) throw new Error('Espera a que Claude termine');
  resolveRun(pid(req), String(req.body.runId), req.body.resolution === 'reverted' ? 'reverted' : 'accepted');
  res.json({ ok: true });
});
app.post('/api/projects/:id/claude/reset', (req, res) => {
  resetSession(pid(req));
  res.json({ ok: true });
});

// ---- conexiones de IA (la llave nunca sale entera de este servidor) ----
app.get('/api/connections', (_req, res) => {
  res.json(connectionInfo());
});
app.put('/api/connections/:provider', async (req, res) => {
  if (req.params.provider !== 'elevenlabs') throw new Error('Servicio desconocido');
  const k = String(req.body.key ?? '').trim();
  if (k.length < 20) throw new Error('Esa llave parece incompleta');
  await testKey(k);
  setKey('elevenlabs', k);
  res.json({ ok: true, info: connectionInfo(), credits: await credits() });
});
app.delete('/api/connections/:provider', (req, res) => {
  if (req.params.provider !== 'elevenlabs') throw new Error('Servicio desconocido');
  setKey('elevenlabs', null);
  res.json(connectionInfo());
});
app.get('/api/gen/voices', async (_req, res) => {
  res.json(await voices());
});
app.get('/api/gen/credits', async (_req, res) => {
  res.json(await credits());
});
app.post('/api/projects/:id/generate', async (req, res) => {
  res.json(await generate(pid(req), req.body, req.body.author === 'claude' ? 'claude' : 'user', req.body.runId));
});

// ---- LUTs ----
app.get('/api/luts', (_req, res) => {
  res.json(listLuts());
});
app.post('/api/luts', (req, res) => {
  res.json({ name: saveLut(String(req.body.name ?? 'LUT'), String(req.body.content ?? '')) });
});
app.delete('/api/luts/:name', (req, res) => {
  removeLut(String(req.params.name));
  res.json({ ok: true });
});
app.post('/api/projects/:id/media/:mid/lut', async (req, res) => {
  await applyLut(pid(req), String(req.params.mid), req.body.name ?? null);
  res.json({ ok: true });
});

// ---- fondo con IA ----
app.get('/api/background', async (_req, res) => {
  res.json({ available: await bgAvailable() });
});
app.post('/api/projects/:id/media/:mid/background', (req, res) => {
  const mode = req.body.mode === 'blur' || req.body.mode === 'remove' ? req.body.mode : null;
  // se responde enseguida: el progreso llega por el WebSocket
  applyBg(pid(req), String(req.params.mid), mode, Number(req.body.amount ?? 0.6)).catch((e) => store.toast(pid(req), 'error', `Fondo con IA: ${e instanceof Error ? e.message : e}`));
  res.json({ ok: true });
});

// ---- movimiento ----
/** Quién hace el cambio (las herramientas de Claude mandan author y runId). */
const actx = (req: Request) => ({ author: req.body?.author === 'claude' ? ('claude' as const) : ('user' as const), runId: req.body?.runId ? String(req.body.runId) : undefined });
const bgErr = (id: string, what: string) => (e: unknown) => store.toast(id, 'error', `${what}: ${e instanceof Error ? e.message : e}`);
app.post('/api/projects/:id/media/:mid/stabilize', (req, res) => {
  const id = pid(req);
  // tarda (dos pasadas): el progreso llega por el WebSocket
  stabilize(id, String(req.params.mid), Number(req.body.strength ?? 0.5), actx(req))
    .then(() => store.toast(id, 'info', 'Video estabilizado'))
    .catch(bgErr(id, 'Estabilizar'));
  res.json({ ok: true });
});
app.post('/api/projects/:id/media/:mid/unstabilize', (req, res) => {
  unstabilize(pid(req), String(req.params.mid), actx(req));
  res.json({ ok: true });
});
app.post('/api/projects/:id/clips/:cid/ramp', async (req, res) => {
  const points = Array.isArray(req.body.points) ? req.body.points.map((x: unknown[]) => [Number(x[0]), Number(x[1])] as [number, number]) : [];
  res.json(await rampClip(pid(req), String(req.params.cid), String(req.body.preset ?? 'Personalizada'), points, actx(req), req.body.audio !== false));
});
app.delete('/api/projects/:id/clips/:cid/ramp', (req, res) => {
  removeRamp(pid(req), String(req.params.cid), actx(req));
  res.json({ ok: true });
});
app.post('/api/projects/:id/clips/:cid/follow', async (req, res) => {
  res.json(await followClip(pid(req), String(req.params.cid), req.body.target === 'person' ? 'person' : 'face', !!req.body.scale, actx(req)));
});
app.delete('/api/projects/:id/clips/:cid/follow', (req, res) => {
  unfollowClip(pid(req), String(req.params.cid), actx(req));
  res.json({ ok: true });
});
app.post('/api/projects/:id/clips/:cid/mask-follow', async (req, res) => {
  res.json(await followMask(pid(req), String(req.params.cid), req.body.target === 'person' ? 'person' : 'face', req.body.scale !== false, actx(req)));
});
app.delete('/api/projects/:id/clips/:cid/mask-follow', (req, res) => {
  unfollowMask(pid(req), String(req.params.cid), actx(req));
  res.json({ ok: true });
});
app.post('/api/projects/:id/multicam/sync', async (req, res) => {
  res.json(await syncClips(pid(req), (req.body.clipIds ?? []).map(String), req.body.group !== false, actx(req)));
});
app.post('/api/projects/:id/multicam/auto', async (req, res) => {
  res.json(await autoCuts(pid(req), Number(req.body.minShot ?? 2), actx(req)));
});

// ---- audio ----
app.post('/api/projects/:id/audio/normalize', (req, res) => {
  const { project } = store.get(pid(req));
  const r = normalizeOps(project, Number(req.body.target ?? -14));
  if (r.ops.length) store.apply(pid(req), r.ops, { author: 'user' }, `Normalizar a ${req.body.target ?? -14} LUFS`);
  res.json({ clips: r.ops.reduce((n, o) => n + (o.op === 'updateClips' ? o.ids.length : 0), 0), missing: r.missing });
});
app.post('/api/projects/:id/audio/duck', (req, res) => {
  const { project } = store.get(pid(req));
  const off = req.body.amount === null;
  const ops = off
    ? project.clips.filter((c) => isMusicClip(project, c)).map((c) => ({ op: 'setKeyframes' as const, id: c.id, prop: 'volume' as const, keyframes: [] }))
    : duckOps(project, Number(req.body.amount ?? -12));
  if (!ops.length) throw new Error('No hay música en una pista de audio');
  if (!off && !speechSpans(project).length) throw new Error('No hay voz transcrita en el timeline');
  store.apply(pid(req), ops, { author: 'user' }, off ? 'Quitar ducking' : 'Bajar música bajo la voz');
  res.json({ clips: ops.length });
});
app.post('/api/projects/:id/media/:mid/beats', async (req, res) => {
  res.json(await analyzeBeats(pid(req), String(req.params.mid)));
});
app.post('/api/projects/:id/media/:mid/clean', async (req, res) => {
  await cleanVoice(pid(req), String(req.params.mid), req.body.on !== false);
  res.json({ ok: true });
});
app.post('/api/projects/:id/audio/analyze', (req, res) => {
  analyzeMissing(pid(req)).catch(() => undefined);
  res.json({ ok: true });
});

// ---- estilos ----
app.get('/api/settings', (_req, res) => {
  res.json({ ...getSettings(), repo: repoOf() });
});
app.put('/api/settings', (req, res) => {
  const dir = req.body.communityDir ? path.resolve(String(req.body.communityDir)) : req.body.communityDir;
  if (dir && !fs.existsSync(dir)) throw new Error('Esa carpeta no existe');
  const repo = req.body.communityRepo;
  if (repo && !/^[\w.-]+\/[\w.-]+$/.test(String(repo).replace(/^https?:\/\/github\.com\//, '').replace(/\.git$|\/+$/g, ''))) throw new Error('Escribe el repositorio como usuario/repositorio');
  res.json({
    ...setSettings({
      ...(dir !== undefined ? { communityDir: dir } : {}),
      ...(req.body.author !== undefined ? { author: String(req.body.author) } : {}),
      ...(repo !== undefined ? { communityRepo: repo ? String(repo) : undefined } : {}),
      ...(['en', 'es', 'zh'].includes(req.body.lang) ? { lang: req.body.lang } : {}),
      ...(req.body.blenderPath !== undefined ? { blenderPath: checkBlenderPath(req.body.blenderPath) } : {}),
    }),
    repo: repoOf(),
  });
  if (req.body.blenderPath !== undefined) void findBlender(true);
});

/** ruta a Blender escrita por el usuario: debe ser el ejecutable (o la carpeta que lo contiene) */
function checkBlenderPath(v: unknown) {
  if (!v) return undefined;
  let p = path.resolve(String(v).trim().replace(/^"|"$/g, ''));
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, process.platform === 'win32' ? 'blender.exe' : 'blender');
  if (!fs.existsSync(p) || !/^blender(\.exe)?$/i.test(path.basename(p))) throw new Error('No encuentro blender.exe en esa ruta');
  return p;
}

// ---- 3D con Blender ----
app.get(
  '/api/blender',
  wrap(async (req, res) => {
    res.json(await blenderStatus(req.query.refresh === '1'));
  }),
);
app.post(
  '/api/blender/pick',
  wrap(async (_req, res) => {
    const files = await pickFiles({ filter: MODEL_FILTER, title: 'Modelo 3D para Cadencia', multi: false });
    res.json({ path: files[0] ?? null });
  }),
);
app.get('/api/blender/models', (req, res) => {
  const project = typeof req.query.project === 'string' && store.exists(req.query.project) ? req.query.project : undefined;
  res.json(findModels(String(req.query.q ?? ''), project));
});
app.get('/api/projects/:id/render3d', (req, res) => {
  res.json(listRenders(pid(req)));
});
app.get('/api/projects/:id/render3d/:job', (req, res) => {
  res.json(getRender(pid(req), String(req.params.job)));
});
app.post(
  '/api/projects/:id/render3d',
  wrap(async (req, res) => {
    const { author, runId, ...body } = req.body ?? {};
    res.json(await startRender(pid(req), body, author === 'claude' ? 'claude' : 'user', runId));
  }),
);
app.post('/api/projects/:id/render3d/:job/cancel', (req, res) => {
  cancelRender(pid(req), String(req.params.job));
  res.json({ ok: true });
});
app.post('/api/styles/:sid/publish', (req, res) => {
  res.json(publishStyle(String(req.params.sid), getSettings().author));
});
// biblioteca en línea (GitHub)
app.get('/api/community/online', async (req, res) => {
  res.json(await refreshOnline(req.query.force === '1'));
});
app.post('/api/styles/:sid/publish-online', (req, res) => {
  res.json(publishOnline(getStyle(String(req.params.sid)), getSettings().author));
});
app.post('/api/styles/:sid/adopt', (req, res) => {
  res.json(adoptStyle(String(req.params.sid)));
});
app.get('/api/styles', (_req, res) => {
  res.json(listStyles());
});
app.post('/api/styles', (req, res) => {
  res.json(saveStyle(req.body));
});
app.delete('/api/styles/:sid', (req, res) => {
  removeStyle(String(req.params.sid));
  res.json({ ok: true });
});
app.get('/api/styles/:sid/download', (req, res) => {
  const st = getStyle(String(req.params.sid));
  const { builtIn: _b, ...clean } = st;
  const name = st.name.replace(/[<>:"/\\|?*]+/g, '_');
  res.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}.estilo`);
  res.type('application/json').send(JSON.stringify(clean, null, 2));
});
app.post('/api/projects/:id/style/apply', (req, res) => {
  res.json(applyStyle(pid(req), String(req.body.styleId), req.body.parts));
});
app.post('/api/projects/:id/style/save', (req, res) => {
  const { project } = store.get(pid(req));
  const name = String(req.body.name ?? '').trim();
  if (!name) throw new Error('Ponle un nombre al estilo');
  const st = saveStyle(styleFromProject(project, { id: uid(10), name, description: req.body.description, recipe: req.body.recipe }));
  store.apply(pid(req), [{ op: 'setStyle', styleId: st.id }], { author: 'user' }, `Guardar estilo «${st.name}»`);
  res.json(st);
});
app.post('/api/projects/:id/captions', (req, res) => {
  const { project } = store.get(pid(req));
  const st = project.styleId ? listStyles().find((x) => x.id === project.styleId) : undefined;
  const maxWords = Number(req.body.maxWords ?? st?.captions?.maxWords ?? 3);
  const chunks = captionChunks(project, maxWords);
  if (!chunks.length) throw new Error('No hay voz transcrita en el timeline');
  const karaoke = req.body.karaoke ?? st?.captions?.karaoke ?? true;
  store.apply(
    pid(req),
    [{ op: 'setCaptions', chunks: karaoke ? chunks : chunks.map(({ karaoke: _k, ...c }) => c), text: { ...st?.text?.caption, preset: 'caption', y: st?.captions?.y ?? 0.75 } }],
    { author: 'user' },
  );
  res.json({ count: chunks.length });
});

// fuentes instaladas en el PC
app.get('/api/fonts/system', async (_req, res) => {
  res.json(await systemFonts());
});

// transcribir lo que quedó sin transcripción
app.post('/api/projects/:id/transcribe', (req, res) => {
  res.json({ queued: transcribeMissing(pid(req)) });
});

// ---- exportación ----
app.post('/api/projects/:id/export', (req, res) => {
  res.json(startExport(pid(req), { scale: Number(req.body.scale ?? 1), quality: req.body.quality === 'alta' ? 'alta' : 'normal', name: req.body.name, range: req.body.range }));
});
app.post('/api/projects/:id/export/:job/cancel', (req, res) => {
  cancelExport(pid(req), String(req.params.job));
  res.json({ ok: true });
});

// archivo ORIGINAL de un medio (lo lee el renderizador al exportar; necesita CORS para decodificarlo con WebCodecs)
app.options('/api/projects/:id/source/:mid', (_req, res) => {
  res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Range', 'Access-Control-Allow-Methods': 'GET, HEAD' }).sendStatus(204);
});
app.get('/api/projects/:id/source/:mid', (req, res) => {
  res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges' });
  const m = store.get(pid(req)).project.media.find((x) => x.id === req.params.mid);
  if (!m) throw new Error('Medio no encontrado');
  const quality = req.query.q === 'edit' ? 'edit' : 'original';
  const lutFile = req.query.q !== 'clean' ? (bgSource(pid(req), m, quality) ?? gradedSource(pid(req), m, quality)) : null;
  if (lutFile) return res.sendFile(lutFile);
  if (req.query.q === 'clean') {
    const clean = path.join(mediaDir(pid(req), m.id), 'clean.m4a');
    if (fs.existsSync(clean)) return res.sendFile(clean);
  }
  // ?q=edit → intermedio de edición si existe (exportaciones hasta 1080p)
  const edit = path.join(mediaDir(pid(req), m.id), 'edit.mp4');
  res.sendFile(req.query.q === 'edit' && fs.existsSync(edit) ? edit : m.path);
});

// mostrar un archivo exportado en el Explorador (solo dentro de la carpeta de exportación)
app.post('/api/reveal', (req, res) => {
  const file = path.resolve(String(req.body.file ?? ''));
  if (!file.startsWith(path.resolve(EXPORT_DIR))) throw new Error('Ruta no permitida');
  spawn('explorer.exe', [`/select,${file}`], { detached: true, windowsHide: false }).unref();
  res.json({ ok: true });
});

// la app de escritorio pide apagar al cerrar la ventana: se guardan los proyectos antes de salir.
// La cabecera propia obliga a una consulta previa CORS, así que una web cualquiera no puede llamarlo.
app.post('/api/shutdown', (req, res) => {
  if (req.get('x-cadencia') !== '1') throw new Error('No permitido');
  store.flushAll();
  res.json({ ok: true });
  setTimeout(() => process.exit(0), 50);
});

// medios procesados (proxies, miniaturas, forma de onda). express.static atiende rangos para el video.
app.use('/files', express.static(PROJECTS_DIR, { maxAge: '1h', fallthrough: false }));

// interfaz compilada (npm run build) para usar sin Vite
const dist = path.join(ROOT, 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api|\/files).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const msg = err instanceof Error ? err.message : String(err);
  res.status(400).json({ error: msg });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws, req) => {
  const id = new URL(req.url ?? '', 'http://x').searchParams.get('project');
  if (!id) return ws.close();
  let unsub = () => {};
  try {
    const l = store.get(id);
    const send = (e: ServerEvent) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(e));
    unsub = store.subscribe(id, send);
    send({ type: 'project', project: l.project, history: { entries: l.entries, index: l.index } });
    send({ type: 'claude', claude: l.claude });
    send({ type: 'export', jobs: listJobs(id) });
    // si la transcripción local se instaló después de importar, ponerse al día
    void whisperAvailable().then((ok) => ok && transcribeMissing(id));
    void analyzeMissing(id).catch(() => undefined);
  } catch {
    ws.close();
  }
  ws.on('close', () => unsub());
});

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.on(sig, () => {
    store.flushAll();
    process.exit(0);
  });
}

cleanupStaleVariants();

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Cadencia · servidor en http://127.0.0.1:${PORT}`);
});
