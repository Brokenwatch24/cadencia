import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const WORKSPACE = process.env.CADENCIA_HOME ?? path.join(ROOT, 'workspace');
export const PROJECTS_DIR = path.join(WORKSPACE, 'projects');
export const PORT = Number(process.env.CADENCIA_PORT ?? 4717);
export const API_BASE = `http://127.0.0.1:${PORT}`;

fs.mkdirSync(PROJECTS_DIR, { recursive: true });

export const projectDir = (id: string) => path.join(PROJECTS_DIR, id);
/** copias de trabajo (opciones de Claude) → proyecto original: comparten sus medios y archivos */
const parents = new Map<string, string>();
export const setParent = (id: string, parent: string) => void parents.set(id, parent);
export const forgetParent = (id: string) => void parents.delete(id);
/** proyecto cuyas carpetas de datos (medios, derivados, generados, subidas) usa `id` */
export const dataId = (id: string) => parents.get(id) ?? id;
/** carpeta de datos de un proyecto (la del original si es una copia de opciones) */
export const dataDir = (id: string) => path.join(PROJECTS_DIR, dataId(id));
export const mediaDir = (pid: string, mid: string) => path.join(PROJECTS_DIR, dataId(pid), 'media', mid);
/** URL pública (servida por express.static) de un archivo dentro de la carpeta del proyecto */
export const fileUrl = (pid: string, ...parts: string[]) => `/files/${dataId(pid)}/${parts.join('/')}`;
