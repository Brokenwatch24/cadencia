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
export const mediaDir = (pid: string, mid: string) => path.join(PROJECTS_DIR, pid, 'media', mid);
/** URL pública (servida por express.static) de un archivo dentro de la carpeta del proyecto */
export const fileUrl = (pid: string, ...parts: string[]) => `/files/${pid}/${parts.join('/')}`;
