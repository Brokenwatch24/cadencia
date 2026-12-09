// Biblioteca comunitaria EN LÍNEA: los estilos viven en la carpeta `comunidad/estilos` del repositorio
// de GitHub de Cadencia. Leer es anónimo: la app baja `comunidad/indice.json` (lo regenera GitHub Actions)
// y los archivos desde raw.githubusercontent.com, sin la API de GitHub (60 consultas/hora). Publicar abre GitHub
// en el navegador con el archivo ya escrito, y GitHub crea solo el fork y la propuesta (pull request).
// Así nadie tiene que darle a Cadencia ninguna llave ni contraseña.
import fs from 'node:fs';
import path from 'node:path';
import { parseStyle, type EditStyle } from '../shared/styles';
import { WORKSPACE } from './config';
import { getSettings } from './settings';

export const DEFAULT_REPO = 'Brokenwatch24/cadencia';
const FOLDER = 'comunidad/estilos';
const BRANCH = 'main';
const CACHE = path.join(WORKSPACE, 'cache', 'comunidad-en-linea.json');
const TTL = 10 * 60_000;
const HEADERS = { 'User-Agent': 'Cadencia-editor' };
const raw = (repo: string, file: string) => `https://raw.githubusercontent.com/${repo}/${BRANCH}/${file}`;

export const repoOf = () => (getSettings().communityRepo || DEFAULT_REPO).replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/+$/, '');

interface Cache {
  repo: string;
  at: number;
  /** sha del archivo → estilo (no se vuelve a descargar si no cambió) */
  files: Record<string, { name: string; url: string; style: EditStyle }>;
  error?: string;
}

let mem: Cache | null = null;

function load(): Cache | null {
  if (mem) return mem;
  try {
    mem = JSON.parse(fs.readFileSync(CACHE, 'utf8'));
  } catch {
    mem = null;
  }
  return mem;
}

function save(c: Cache) {
  mem = c;
  fs.mkdirSync(path.dirname(CACHE), { recursive: true });
  fs.writeFileSync(CACHE, JSON.stringify(c));
}

/** Estilos en línea ya descargados (sin red). */
export function cachedOnline(): EditStyle[] {
  const c = load();
  if (!c || c.repo !== repoOf()) return [];
  return Object.values(c.files)
    .map((f) => ({ ...f.style, source: 'online' as const, onlineUrl: f.url }))
    .sort((a, b) => (b.publishedAt ?? b.createdAt ?? 0) - (a.publishedAt ?? a.createdAt ?? 0));
}

let pending: Promise<unknown> | null = null;

/** Actualiza la lista desde GitHub (como mucho cada 10 minutos salvo `force`). */
export async function refreshOnline(force = false): Promise<{ count: number; repo: string; error?: string; at: number }> {
  const repo = repoOf();
  const c = load();
  if (!force && c && c.repo === repo && Date.now() - c.at < TTL) return { count: Object.keys(c.files).length, repo, error: c.error, at: c.at };
  if (pending) await pending;
  const job = (async () => {
    const prev = c && c.repo === repo ? c.files : {};
    try {
      const r = await fetch(raw(repo, 'comunidad/indice.json'), { headers: HEADERS, signal: AbortSignal.timeout(15_000) });
      if (r.status === 404) throw new Error(`No encuentro la biblioteca en github.com/${repo}`);
      if (!r.ok) throw new Error(`GitHub respondió ${r.status}: se muestra la última lista descargada`);
      const index = (await r.json()) as { estilos?: { file: string; sha: string }[] };
      const files: Cache['files'] = {};
      const todo = (index.estilos ?? [])
        .filter((f) => /^[\w.-]+\.estilo$/.test(f.file))
        .map((f) => ({ name: f.file, sha: f.sha, download_url: raw(repo, `${FOLDER}/${f.file}`), html_url: `https://github.com/${repo}/blob/${BRANCH}/${FOLDER}/${f.file}` }));
      // descarga en paralelo (de 6 en 6) solo los que cambiaron
      for (let i = 0; i < todo.length; i += 6) {
        await Promise.all(
          todo.slice(i, i + 6).map(async (f) => {
            if (prev[f.sha]) return void (files[f.sha] = prev[f.sha]);
            try {
              const raw = await fetch(f.download_url, { headers: { 'User-Agent': HEADERS['User-Agent'] }, signal: AbortSignal.timeout(15_000) });
              if (!raw.ok) return;
              const { source: _s, builtIn: _b, ...style } = parseStyle(await raw.json());
              files[f.sha] = { name: f.name, url: f.html_url, style };
            } catch {
              /* archivo dañado o que no es un estilo: se ignora */
            }
          }),
        );
      }
      save({ repo, at: Date.now(), files });
    } catch (e) {
      save({ repo, at: Date.now(), files: prev, error: e instanceof Error ? e.message : String(e) });
    }
  })();
  pending = job;
  await job;
  pending = null;
  const n = load()!;
  return { count: Object.keys(n.files).length, repo, error: n.error, at: n.at };
}

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'estilo';

/**
 * Prepara la publicación: el archivo .estilo limpio y la dirección de GitHub que lo crea en la biblioteca.
 * Si el contenido es demasiado largo para ir en la dirección, la app lo copia al portapapeles.
 */
export function publishOnline(st: EditStyle, author?: string) {
  if (st.source === 'builtin' || st.builtIn) throw new Error('Los estilos incluidos ya los tiene todo el mundo');
  const { builtIn: _b, source: _s, onlineUrl: _u, ...clean } = st as EditStyle & { onlineUrl?: string };
  const out = { ...clean, author: author || clean.author, publishedAt: Date.now() };
  const content = JSON.stringify(out, null, 2) + '\n';
  const filename = `${slug(st.name)}-${st.id.replace(/[^\w-]/g, '').slice(0, 10)}.estilo`;
  const base = `https://github.com/${repoOf()}/new/${BRANCH}/${FOLDER}?filename=${encodeURIComponent(filename)}`;
  const withValue = `${base}&value=${encodeURIComponent(content)}`;
  const fits = withValue.length < 7500;
  return { filename, content, url: fits ? withValue : base, needsPaste: !fits, repo: repoOf() };
}
