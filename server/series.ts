// Series: un formato fijo (estilo, guía, tipo de video) del que salen capítulos.
// Cada capítulo es un proyecto normal con `project.series`; Claude lo monta siguiendo la guía de la serie
// y la estructura de los capítulos anteriores.
import fs from 'node:fs';
import path from 'node:path';
import { projectDuration, uid } from '../shared/ops';
import { graphicLabel } from '../shared/graphics';
import type { Aspect, Project, Series, SeriesSummary } from '../shared/types';
import { startRun } from './claude';
import { WORKSPACE } from './config';
import { store } from './store';
import { listStyles } from './styles';
import { startVariants } from './variants';

const DIR = path.join(WORKSPACE, 'series');
fs.mkdirSync(DIR, { recursive: true });

const file = (id: string) => {
  if (!/^[\w-]+$/.test(id)) throw new Error('Serie no válida');
  return path.join(DIR, `${id}.json`);
};

export function getSeries(id: string): Series {
  try {
    return JSON.parse(fs.readFileSync(file(id), 'utf8'));
  } catch {
    throw new Error('Serie no encontrada');
  }
}

function save(s: Series) {
  s.updatedAt = Date.now();
  fs.writeFileSync(file(s.id), JSON.stringify(s, null, 2));
  return s;
}

/** Capítulos de una serie (proyectos), del primero al último. */
export function episodes(id: string) {
  return store
    .list()
    .filter((p) => p.series?.id === id)
    .sort((a, b) => (a.series!.n ?? 0) - (b.series!.n ?? 0));
}

export function listSeries(): SeriesSummary[] {
  const all = store.list();
  return fs
    .readdirSync(DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f): SeriesSummary | null => {
      try {
        const s: Series = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
        const eps = all.filter((p) => p.series?.id === s.id);
        return { ...s, episodes: eps.length, thumb: eps.find((p) => p.thumb)?.thumb, lastAt: Math.max(s.updatedAt, ...eps.map((p) => p.updatedAt)) };
      } catch {
        return null;
      }
    })
    .filter((s): s is SeriesSummary => !!s)
    .sort((a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0));
}

const ASPECTS: Aspect[] = ['9:16', '16:9', '1:1', '4:5'];

function clean(input: Partial<Series>): Partial<Series> {
  const out: Partial<Series> = {};
  if (input.name !== undefined) out.name = String(input.name).trim().slice(0, 80) || 'Serie sin nombre';
  if (input.premise !== undefined) out.premise = String(input.premise).slice(0, 2000);
  if (input.guide !== undefined) out.guide = String(input.guide).slice(0, 4000);
  if (input.kind !== undefined) out.kind = input.kind === 'footage' ? 'footage' : 'generated';
  if (input.aspect !== undefined && ASPECTS.includes(input.aspect)) out.aspect = input.aspect;
  if (input.styleId !== undefined) out.styleId = input.styleId || undefined;
  if (input.duration !== undefined) out.duration = Math.max(5, Math.min(600, Math.round(Number(input.duration) || 30)));
  if (input.options !== undefined) out.options = Math.max(1, Math.min(4, Math.round(Number(input.options) || 1)));
  return out;
}

export function createSeries(input: Partial<Series>): Series {
  const now = Date.now();
  return save({ id: uid(10), name: 'Serie sin nombre', premise: '', guide: '', kind: 'generated', aspect: '9:16', duration: 30, options: 1, createdAt: now, updatedAt: now, ...clean(input) } as Series);
}

export function updateSeries(id: string, patch: Partial<Series>): Series {
  const s = { ...getSeries(id), ...clean(patch) };
  if (patch.styleId === '') delete s.styleId;
  return save(s);
}

/** Borra la serie; sus capítulos quedan como proyectos normales. */
export function removeSeries(id: string) {
  for (const e of episodes(id)) {
    const l = store.get(e.id);
    delete l.project.series;
    store.apply(e.id, [], { author: 'user' });
  }
  fs.rmSync(file(id), { force: true });
}

const sec = (f: number, fps: number) => (f / fps).toFixed(1);

/** Esquema de un capítulo (qué textos e infografías lleva y cuándo), para repetir la estructura. */
function outline(p: Project) {
  const fps = p.fps;
  const lines: string[] = [];
  const bySTart = [...p.clips].sort((a, b) => a.start - b.start);
  for (const c of bySTart) {
    const track = p.tracks.find((t) => t.id === c.trackId);
    const when = `${sec(c.start, fps)}–${sec(c.start + c.dur, fps)} s`;
    if (c.kind === 'text' && c.text) {
      if (track?.name === 'Subtítulos') continue;
      const t = c.text;
      lines.push(
        `${when} · ${t.graphic ? `infografía ${t.graphic.kind}` : `texto ${t.preset}`} «${graphicLabel(t).slice(0, 60)}» (fuente ${t.font ?? 'por defecto'}, ${t.size}px, y ${t.y}, color ${t.color}${t.graphic?.pattern ? `, fondo ${t.graphic.pattern}` : ''}, anim ${t.anim})`,
      );
    } else {
      const m = p.media.find((x) => x.id === c.mediaId);
      if (m?.gen) lines.push(`${when} · ${m.gen.kind === 'voice' ? 'locución' : m.gen.kind === 'music' ? 'música' : 'efecto'} generada${m.gen.kind !== 'voice' ? ` («${m.gen.prompt.slice(0, 60)}»)` : ''}`);
    }
    if (lines.length >= 40) break;
  }
  const subs = p.clips.some((c) => p.tracks.find((t) => t.id === c.trackId)?.name === 'Subtítulos');
  return `Duración ${sec(projectDuration(p), fps)} s.${subs ? ' Lleva subtítulos.' : ''}\n${lines.join('\n')}`;
}

/** Instrucciones para Claude al montar un capítulo (no se muestran en el chat). */
function episodeBrief(s: Series, p: Project) {
  const ep = p.series!;
  const prev = episodes(s.id).filter((e) => e.id !== p.id && (e.series?.n ?? 0) < ep.n);
  const last = prev.at(-1);
  let lastOutline = '';
  if (last) {
    try {
      lastOutline = outline(store.get(last.id).project);
    } catch {
      /* capítulo borrado */
    }
  }
  const style = s.styleId ? listStyles().find((x) => x.id === s.styleId) : undefined;
  const how =
    s.kind === 'generated'
      ? [
          'Este capítulo se crea ENTERO desde cero, sin grabaciones:',
          '- Fondo: add_graphic kind "background" durante todo el video (puedes cambiar de dibujo o colores por bloques).',
          '- Cuenta el tema en escenas de 3 a 6 segundos: títulos (add_text), infografías (add_graphic: counter, bars, list, progress, quote, card, compare) para datos e ideas, y textos cortos.',
          '- Voz y música: comprueba con list_voices si hay llave de ElevenLabs. Si la hay, escribe un guion breve, genera la locución con generate_audio (voz) y ajusta las escenas a lo que dice; añade música de fondo suave y efectos donde sumen. Si no hay llave, cuenta todo con textos en pantalla y escenas un poco más largas.',
          '- Usa la misma composición, colores y tipografías en todo el video y, si hay capítulos anteriores, la misma estructura que ellos.',
        ].join('\n')
      : [
          'Este capítulo se monta con material grabado que ya está importado (míralo con get_project, get_transcript y get_frames):',
          '- Quita silencios, errores y repeticiones; deja un buen ritmo.',
          '- Añade títulos, subtítulos y, cuando se mencionen datos, cifras, pasos o comparaciones, infografías (add_graphic) que los expliquen.',
          '- Si hace falta una pausa o una pantalla de transición, usa add_graphic "background" (tapa el video en ese tramo).',
          '- Mantén la misma estructura visual que los capítulos anteriores.',
        ].join('\n');
  return [
    `SERIE «${s.name}» · capítulo ${ep.n}.`,
    s.premise && `De qué trata la serie: ${s.premise}`,
    s.guide && `Guía de la serie (respétala siempre):\n${s.guide}`,
    style && `Estilo de la serie: «${style.name}» (id ${style.id}). Aplícalo con apply_style si el proyecto no lo tiene.`,
    `Formato ${s.aspect}, duración objetivo de unos ${s.duration} s.`,
    prev.length ? `Capítulos anteriores (no repitas sus temas; mantén la continuidad):\n${prev.map((e) => `${e.series!.n}. ${e.series!.topic}`).join('\n')}` : 'Es el primer capítulo: define una estructura que se pueda repetir en los siguientes.',
    lastOutline && `Estructura del capítulo ${last!.series!.n} (repite este esquema visual):\n${lastOutline}`,
    how,
    `TEMA DE ESTE CAPÍTULO: ${ep.topic}`,
    ep.notes && `Notas de la persona: ${ep.notes}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Crea el proyecto de un capítulo nuevo. Si la serie es generada (o `build`), Claude lo monta enseguida. */
export async function newEpisode(id: string, topic: string, notes: string, options: number | undefined, build: boolean) {
  const s = getSeries(id);
  if (!topic.trim()) throw new Error('Escribe de qué trata el capítulo');
  const n = Math.max(0, ...episodes(id).map((e) => e.series!.n ?? 0)) + 1;
  const p = store.create(`${s.name} · ${n}. ${topic.trim().slice(0, 60)}`, s.aspect);
  const l = store.get(p.id);
  l.project.series = { id: s.id, n, topic: topic.trim(), notes: notes.trim() || undefined };
  if (s.styleId) l.project.styleId = s.styleId;
  store.apply(p.id, [], { author: 'user' });
  save(s);
  if (build || s.kind === 'generated') await buildEpisode(p.id, options ?? s.options ?? 1);
  return p.id;
}

/** Claude monta (o vuelve a montar) un capítulo siguiendo la serie. */
export async function buildEpisode(pid: string, options = 1) {
  const p = store.get(pid).project;
  if (!p.series) throw new Error('Este proyecto no es un capítulo de una serie');
  const s = getSeries(p.series.id);
  const brief = episodeBrief(s, p);
  const text = `Monta el capítulo ${p.series.n} de «${s.name}»: ${p.series.topic}`;
  if (options > 1) await startVariants(pid, text, undefined, options, brief);
  else await startRun(pid, text, undefined, { prefix: brief });
  p.series.built = true;
  store.apply(pid, [], { author: 'user' });
}
