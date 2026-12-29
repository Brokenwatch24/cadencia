// Puente con Claude Code: lanza `claude -p` (modo sin interfaz, con la sesión del usuario)
// conectado al servidor MCP de Cadencia, y convierte su salida en pasos y mensajes para la interfaz.
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { fmtTime, uid } from '../shared/ops';
import type { ClaudeRun, ClaudeStep } from '../shared/types';
import { API_BASE, ROOT, projectDir } from './config';
import { store } from './store';
import { listStyles } from './styles';
import { getSettings } from './settings';

const pexec = promisify(execFile);
const CLAUDE_BIN = process.env.CADENCIA_CLAUDE_BIN ?? 'claude';

let version: string | null | undefined;
export async function claudeVersion() {
  if (version !== undefined) return version;
  try {
    const { stdout } = await pexec(CLAUDE_BIN, ['--version'], { windowsHide: true, timeout: 15000 });
    version = stdout.trim().split(' ')[0];
  } catch {
    version = null;
  }
  return version;
}

const SYSTEM = `Eres el editor de video integrado en Cadencia, un editor local. El usuario te habla desde el panel lateral mientras mira el timeline.
Reglas:
- Trabaja SOLO con las herramientas mcp__cadencia__*. Los tiempos de las herramientas van en SEGUNDOS del timeline (no de la fuente), salvo que la herramienta diga otra cosa.
- Antes de editar llama a get_project. Para decidir sobre el contenido usa get_transcript (lo que se dice) y get_frames (cómo se ve).
- Si el mensaje trae un RANGO seleccionado, limita tus cambios a ese rango salvo que te pidan otra cosa.
- No pidas confirmación: el usuario ve cada cambio en vivo y puede deshacerlo todo con un clic.
- Cortes limpios: no cortes palabras a la mitad; deja ~0,1 s de aire antes y después de la voz.
- Títulos y textos: cortos, en el idioma del video, con la palabra clave resaltada (highlight).
- 3D: con Blender puedes poner modelos 3D (render_3d_model), títulos 3D (render_3d_title), escenas que programas tú (render_blender_script) o un .blend (render_blend_file). Salen como clips transparentes en una pista «3D». Úsalo cuando lo pidan o cuando un elemento 3D aporte de verdad.
- Al terminar responde en 1 a 3 frases, sin markdown, qué cambiaste y dónde (con tiempos mm:ss).`;

const LANG_RULE: Record<string, string> = {
  en: '- Reply to the user in English. Write titles and captions in the language spoken in the video (English if there is no speech).',
  es: '- Responde al usuario en español. Escribe títulos y textos en el idioma que se habla en el video (español si no hay voz).',
  zh: '- 用简体中文回复用户。标题和字幕使用视频中所说的语言（没有人声时用简体中文）。',
};
/** reglas + el idioma elegido en la interfaz */
const systemPrompt = () => `${SYSTEM}\n${LANG_RULE[getSettings().lang ?? 'en'] ?? LANG_RULE.en}`;

const TOOL_LABEL: Record<string, (i: any) => string> = {
  get_project: () => 'Leyendo el proyecto',
  list_fonts: () => 'Revisando las fuentes disponibles',
  list_styles: () => 'Revisando los estilos',
  get_beats: () => 'Escuchando el ritmo',
  list_voices: () => 'Revisando las voces',
  set_effects: () => 'Aplicando efectos',
  apply_lut: (i) => (i.name ? 'Aplicando el LUT' : 'Revisando los LUTs'),
  color_grade: () => 'Corrigiendo el color',
  chroma_key: () => 'Aplicando croma',
  speed_ramp: () => 'Creando la rampa de velocidad',
  stabilize: () => 'Estabilizando',
  follow: (i) => (i.stop ? 'Dejando de seguir' : 'Siguiendo la cara'),
  add_sticker: () => 'Agregando un sticker',
  add_text_template: () => 'Agregando una plantilla',
  multicam: (i) => (i.action === 'sync' ? 'Sincronizando cámaras' : 'Cortando entre cámaras'),
  set_background: (i) => (i.mode === 'none' ? 'Restaurando el fondo' : i.mode === 'blur' ? 'Desenfocando el fondo' : 'Quitando el fondo'),
  generate_audio: (i) => (i.kind === 'voice' ? 'Generando la voz' : i.kind === 'music' ? 'Generando la música' : 'Generando el efecto'),
  normalize_audio: () => 'Emparejando el volumen',
  duck_music: () => 'Bajando la música bajo la voz',
  clean_voice: () => 'Limpiando la voz',
  apply_style: () => 'Aplicando el estilo',
  add_captions: () => 'Creando subtítulos',
  set_transition: (i) => (i?.kind === 'none' ? 'Quitando una transición' : 'Agregando una transición'),
  get_transcript: (i) => (i?.start !== undefined ? `Leyendo transcripción ${t(i.start)}–${t(i.end)}` : 'Leyendo la transcripción'),
  get_frames: (i) => `Analizando fotogramas ${t(i?.start)}–${t(i?.end)}`,
  find_silences: () => 'Buscando silencios',
  cut_ranges: (i) => `Quitando ${i?.ranges?.length ?? ''} tramo(s)`,
  split_at: (i) => `Cortando en ${t(i?.time)}`,
  trim_clip: () => 'Recortando un clip',
  move_clip: () => 'Moviendo un clip',
  delete_clips: () => 'Borrando clips',
  set_clip: () => 'Ajustando un clip',
  set_speed: (i) => `Velocidad ${i?.speed}×`,
  animate: (i) => `Animando ${i?.property ?? ''}`,
  add_zoom: () => 'Agregando zoom',
  add_text: (i) => `Agregando título «${String(i?.text ?? '').slice(0, 30)}»`,
  set_text: () => 'Editando un texto',
  add_media_clip: () => 'Insertando un clip',
  set_aspect: (i) => `Formato ${i?.aspect}`,
  add_marker: () => 'Dejando un marcador',
  add_graphic: (i) => `Agregando una infografía (${i?.kind ?? ''})`,
  set_graphic: () => 'Editando una infografía',
  blender_status: () => 'Buscando Blender',
  find_3d_models: () => 'Buscando modelos 3D',
  render_3d_model: () => 'Renderizando el modelo 3D en Blender',
  render_3d_title: (i) => `Renderizando el título 3D «${String(i?.text ?? '').slice(0, 30)}»`,
  render_blender_script: () => 'Creando una escena 3D en Blender',
  render_blend_file: () => 'Renderizando el archivo de Blender',
};

function t(sec: unknown) {
  const s = Number(sec);
  if (!Number.isFinite(s)) return '';
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`;
}

interface Active {
  proc: ChildProcess;
  run: ClaudeRun;
  beforeEntry: number;
  messageId: string;
}

const active = new Map<string, Active>();
const beforeEntries = new Map<string, number>(); // runId -> entrada del historial anterior

/** Punto del historial al que vuelve «Deshacer» de una ejecución creada fuera de startRun (opciones). */
export function registerBefore(runId: string, entryId: number) {
  beforeEntries.set(runId, entryId);
}

export function isRunning(pid: string) {
  return active.has(pid);
}

export interface RunOptions {
  /** continuar (bifurcando) la conversación de otro proyecto: las opciones parten de la charla del proyecto original */
  forkFrom?: { sessionId?: string; cwd: string };
  /** instrucciones que se anteponen al mensaje (no se muestran en el chat) */
  prefix?: string;
}

export async function startRun(pid: string, text: string, range?: { start: number; end: number }, opts: RunOptions = {}) {
  if (active.has(pid)) throw new Error('Claude ya está trabajando en este proyecto');
  const v = await claudeVersion();
  if (!v) throw new Error('No se encontró Claude Code. Instálalo y abre sesión con `claude` en una terminal.');
  const { project } = store.get(pid);
  const state = store.claude(pid);

  const run: ClaudeRun = { id: uid(), status: 'running', steps: [], changes: 0, startedAt: Date.now() };
  state.runs.push(run);
  state.messages.push({ id: uid(), role: 'user', text, range, runId: run.id, at: Date.now() });
  const reply = { id: uid(), role: 'assistant' as const, text: '', runId: run.id, at: Date.now() };
  state.messages.push(reply);
  state.available = true;
  state.version = v;
  beforeEntries.set(run.id, store.currentEntryId(pid));
  store.claudeChanged(pid);

  // configuración MCP por ejecución (lleva el id de la ejecución para marcar los cambios)
  const dir = projectDir(pid);
  const cfg = path.join(dir, 'mcp.json');
  const tsxCli = path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  fs.writeFileSync(
    cfg,
    JSON.stringify({
      mcpServers: {
        cadencia: {
          command: process.execPath,
          args: [tsxCli, path.join(ROOT, 'server', 'mcp.ts')],
          env: { CADENCIA_API: API_BASE, CADENCIA_PROJECT: pid, CADENCIA_RUN: run.id },
        },
      },
    }),
  );

  const fps = project.fps;
  let prompt = text;
  if (opts.prefix) prompt = `${opts.prefix}\n\n${prompt}`;
  if (range) {
    prompt =
      `RANGO SELECCIONADO: ${t(range.start / fps)} a ${t(range.end / fps)} (segundos ${(range.start / fps).toFixed(2)}–${(range.end / fps).toFixed(2)}).\n\n` +
      text;
  }
  // estilo activo del proyecto: su receta guía cómo edita Claude
  const style = project.styleId ? listStyles().find((x) => x.id === project.styleId) : undefined;
  if (style) {
    prompt =
      `ESTILO ACTIVO: «${style.name}» (id ${style.id}). ${style.description ?? ''}\n` +
      (style.recipe ? `Receta del estilo: ${style.recipe}\n` : '') +
      'Respeta este estilo en lo que hagas (puedes usar apply_style y add_captions).\n\n' +
      prompt;
  }

  const args = [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--mcp-config', cfg,
    '--strict-mcp-config',
    '--tools', '',
    '--allowedTools', 'mcp__cadencia',
    '--append-system-prompt', systemPrompt(),
    '--setting-sources', 'project',
  ];
  if (state.sessionId) args.push('--resume', state.sessionId);
  else if (opts.forkFrom?.sessionId) args.push('--resume', opts.forkFrom.sessionId, '--fork-session');

  // las sesiones de Claude Code se guardan por carpeta: para bifurcar hay que arrancar en la del original
  const proc = spawn(CLAUDE_BIN, args, { cwd: opts.forkFrom?.cwd ?? dir, windowsHide: true, env: { ...process.env } });
  const a: Active = { proc, run, beforeEntry: beforeEntries.get(run.id)!, messageId: reply.id };
  active.set(pid, a);
  proc.stdin!.write(prompt);
  proc.stdin!.end();

  let buf = '';
  let stderr = '';
  proc.stdout!.on('data', (d) => {
    buf += d;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop()!;
    for (const line of lines) if (line.trim()) handleLine(pid, a, line);
  });
  proc.stderr!.on('data', (d) => (stderr += d));
  proc.on('error', (e) => finish(pid, a, 'error', e.message));
  proc.on('close', (code) => {
    if (buf.trim()) handleLine(pid, a, buf);
    if (a.run.status === 'running') {
      finish(pid, a, code === 0 ? 'done' : 'error', code === 0 ? undefined : stderr.trim().split('\n').slice(-3).join(' ') || `Claude salió con código ${code}`);
    }
  });
  return run;
}

function handleLine(pid: string, a: Active, line: string) {
  let ev: any;
  try {
    ev = JSON.parse(line);
  } catch {
    return;
  }
  const state = store.claude(pid);
  const msg = state.messages.find((m) => m.id === a.messageId)!;
  if (ev.type === 'system' && ev.subtype === 'init' && ev.session_id) {
    state.sessionId = ev.session_id;
  } else if (ev.type === 'assistant') {
    for (const c of ev.message?.content ?? []) {
      if (c.type === 'text' && c.text?.trim()) {
        msg.text = msg.text ? `${msg.text}\n\n${c.text.trim()}` : c.text.trim();
      } else if (c.type === 'tool_use') {
        const name = String(c.name).replace(/^mcp__cadencia__/, '');
        const step: ClaudeStep = { id: c.id, tool: name, label: (TOOL_LABEL[name] ?? (() => name))(c.input), status: 'running' };
        a.run.steps.push(step);
      }
    }
  } else if (ev.type === 'user') {
    for (const c of ev.message?.content ?? []) {
      if (c.type === 'tool_result') {
        const step = a.run.steps.find((s) => s.id === c.tool_use_id);
        if (step) step.status = c.is_error ? 'error' : 'done';
      }
    }
  } else if (ev.type === 'result') {
    if (ev.session_id) state.sessionId = ev.session_id;
    if (ev.is_error || ev.subtype !== 'success') {
      finish(pid, a, 'error', typeof ev.result === 'string' ? ev.result : 'Claude no pudo terminar');
      return;
    }
    // la respuesta final reemplaza los comentarios intermedios («ahora los stickers…»)
    if (typeof ev.result === 'string' && ev.result.trim()) msg.text = ev.result.trim();
    finish(pid, a, 'done');
    return;
  }
  store.claudeChanged(pid);
}

function finish(pid: string, a: Active, status: ClaudeRun['status'], error?: string) {
  if (a.run.status !== 'running') return;
  a.run.status = status;
  a.run.error = error;
  a.run.endedAt = Date.now();
  for (const s of a.run.steps) if (s.status === 'running') s.status = status === 'done' ? 'done' : 'error';
  const { entries } = store.history(pid);
  a.run.changes = entries.filter((e) => e.runId === a.run.id).length;
  const state = store.claude(pid);
  const msg = state.messages.find((m) => m.id === a.messageId);
  if (msg && !msg.text) msg.text = status === 'stopped' ? 'Detenido.' : error ? `No pude terminar: ${error}` : 'Listo.';
  active.delete(pid);
  store.claudeChanged(pid);
}

export function stopRun(pid: string) {
  const a = active.get(pid);
  if (!a) return;
  // en Windows hay que matar el árbol (claude + servidor MCP)
  if (process.platform === 'win32' && a.proc.pid) spawn('taskkill', ['/pid', String(a.proc.pid), '/T', '/F'], { windowsHide: true });
  else a.proc.kill();
  finish(pid, a, 'stopped');
}

export function resolveRun(pid: string, runId: string, resolution: 'accepted' | 'reverted') {
  const state = store.claude(pid);
  const run = state.runs.find((r) => r.id === runId);
  if (!run) throw new Error('Esa ejecución ya no existe');
  if (resolution === 'accepted') {
    store.apply(pid, [{ op: 'acceptRun', runId }], { author: 'user' }, 'Aceptar cambios de Claude');
  } else {
    const before = beforeEntries.get(runId);
    if (before === undefined) throw new Error('No encuentro el punto anterior a esa edición');
    store.revertTo(pid, before, 'Deshacer cambios de Claude');
  }
  run.resolution = resolution;
  store.claudeChanged(pid);
}

export function resetSession(pid: string) {
  const state = store.claude(pid);
  state.sessionId = undefined;
  state.messages.push({ id: uid(), role: 'system', text: 'Conversación nueva. Claude no recuerda lo anterior.', at: Date.now() });
  store.claudeChanged(pid);
}

export const fmt = fmtTime;
