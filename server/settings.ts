// Ajustes de la app en el perfil del usuario (~/.cadencia/ajustes.json).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface Settings {
  /** carpeta compartida (Drive, Dropbox, red…) con estilos de la comunidad */
  communityDir?: string;
  /** nombre con el que publicas estilos */
  author?: string;
  /** repositorio de GitHub de la biblioteca en línea (owner/repo); por defecto el oficial de Cadencia */
  communityRepo?: string;
  /** versión que el usuario pidió no volver a ofrecer al actualizar */
  skipVersion?: string;
  /** idioma de la interfaz; Claude responde y escribe los textos en este idioma */
  lang?: 'en' | 'es' | 'zh';
  /** ruta a blender.exe si no está en un sitio estándar */
  blenderPath?: string;
}

const FILE = path.join(os.homedir(), '.cadencia', 'ajustes.json');

export function getSettings(): Settings {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return {};
  }
}

export function setSettings(patch: Partial<Settings>) {
  const next = { ...getSettings(), ...patch };
  for (const k of Object.keys(next) as (keyof Settings)[]) if (!next[k]) delete next[k];
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(next, null, 2));
  return next;
}
