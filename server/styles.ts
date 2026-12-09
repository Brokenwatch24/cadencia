// Biblioteca local de estilos: los incluidos + los del usuario (workspace/styles/*.estilo).
import fs from 'node:fs';
import path from 'node:path';
import { uid } from '../shared/ops';
import { BUILTIN_STYLES, parseStyle, styleOps, styleParts, type EditStyle, type StylePart } from '../shared/styles';
import { WORKSPACE } from './config';
import { store } from './store';
import { getSettings } from './settings';
import { cachedOnline } from './community';

export const STYLES_DIR = path.join(WORKSPACE, 'styles');

const fileOf = (id: string) => path.join(STYLES_DIR, `${id.replace(/[^\w-]/g, '_')}.estilo`);

function readDir(dir: string | undefined, source: 'own' | 'community'): EditStyle[] {
  const out: EditStyle[] = [];
  if (!dir || !fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.estilo')) continue;
    try {
      out.push({ ...parseStyle(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))), source });
    } catch {
      /* archivo dañado: se ignora */
    }
  }
  return out.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

export function listStyles(): EditStyle[] {
  const own = readDir(STYLES_DIR, 'own');
  const ids = new Set(own.map((x) => x.id));
  const community = readDir(getSettings().communityDir, 'community').filter((x) => !ids.has(x.id));
  for (const c of community) ids.add(c.id);
  const online = cachedOnline().filter((x) => !ids.has(x.id));
  return [...own, ...community, ...online, ...BUILTIN_STYLES.map((b) => ({ ...b, source: 'builtin' as const }))];
}

/** Publica un estilo propio en la carpeta comunitaria (con autor). */
export function publishStyle(id: string, author?: string) {
  const dir = getSettings().communityDir;
  if (!dir) throw new Error('Elige primero la carpeta de la comunidad');
  if (!fs.existsSync(dir)) throw new Error('No encuentro la carpeta de la comunidad');
  const st = getStyle(id);
  if (st.source === 'builtin') throw new Error('Los estilos incluidos ya los tiene todo el mundo');
  const { builtIn: _b, source: _s, onlineUrl: _u, ...clean } = st;
  const out = { ...clean, author: author || clean.author, publishedAt: Date.now() };
  fs.writeFileSync(path.join(dir, `${st.name.replace(/[<>:"/\\|?*]+/g, '_')} (${st.id}).estilo`), JSON.stringify(out, null, 2));
  return out;
}

/** Copia un estilo de la comunidad a «mis estilos». */
export function adoptStyle(id: string) {
  const { onlineUrl: _u, ...st } = getStyle(id);
  return saveStyle({ ...st, id: uid(10), createdAt: Date.now() });
}

export function getStyle(id: string): EditStyle {
  const s = listStyles().find((x) => x.id === id);
  if (!s) throw new Error('Estilo no encontrado');
  return s;
}

/** Guarda un estilo del usuario (los incluidos no se sobrescriben: se guarda una copia). */
export function saveStyle(raw: unknown): EditStyle {
  const { source: _src, ...s } = parseStyle(raw);
  if (!s.id || BUILTIN_STYLES.some((b) => b.id === s.id)) s.id = uid(10);
  s.createdAt ??= Date.now();
  fs.mkdirSync(STYLES_DIR, { recursive: true });
  fs.writeFileSync(fileOf(s.id), JSON.stringify(s, null, 2));
  return s;
}

export function removeStyle(id: string) {
  if (BUILTIN_STYLES.some((b) => b.id === id)) throw new Error('Los estilos incluidos no se pueden borrar');
  if (!fs.existsSync(fileOf(id))) throw new Error('Solo puedes borrar tus estilos (los de la comunidad viven en su carpeta)');
  fs.rmSync(fileOf(id), { force: true });
}

/** Aplica un estilo al proyecto como un solo paso del historial. */
export function applyStyle(pid: string, styleId: string, parts: StylePart[] | undefined, author: 'user' | 'claude' = 'user', runId?: string) {
  const s = getStyle(styleId);
  const { project } = store.get(pid);
  // sin `parts` se aplica todo; con una lista vacía solo se marca como estilo activo
  const chosen = parts ?? styleParts(s);
  const ops = [{ op: 'setStyle' as const, styleId: s.id }, ...styleOps(project, s, chosen)];
  store.apply(pid, ops, { author, runId }, `Estilo «${s.name}»`);
  const captions = chosen.includes('captions') && s.captions;
  const hadWords = ops.some((o) => o.op === 'setCaptions');
  return { applied: chosen, warning: captions && !hadWords ? 'No hay transcripción en el timeline: no se pudieron crear subtítulos.' : undefined };
}
