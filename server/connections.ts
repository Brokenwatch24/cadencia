// Llaves de servicios de IA. Se guardan SOLO en el perfil del usuario (~/.cadencia/conexiones.json),
// nunca en los proyectos ni en los .estilo, y la interfaz solo recibe una versión enmascarada.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type Provider = 'elevenlabs';

const DIR = path.join(os.homedir(), '.cadencia');
const FILE = path.join(DIR, 'conexiones.json');
const ENV: Record<Provider, string> = { elevenlabs: 'ELEVENLABS_API_KEY' };

function readAll(): Partial<Record<Provider, string>> {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return {};
  }
}

export function getKey(p: Provider): string | undefined {
  return readAll()[p] || process.env[ENV[p]] || undefined;
}

export function setKey(p: Provider, key: string | null) {
  const all = readAll();
  if (key) all[p] = key.trim();
  else delete all[p];
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(all, null, 2), { mode: 0o600 });
}

export const mask = (k: string) => (k.length <= 10 ? '••••' : `${k.slice(0, 3)}…${k.slice(-4)}`);

export function connectionInfo() {
  const file = readAll();
  return (Object.keys(ENV) as Provider[]).map((p) => {
    const k = getKey(p);
    return { provider: p, set: !!k, masked: k ? mask(k) : undefined, source: file[p] ? 'archivo' : k ? 'variable de entorno' : undefined };
  });
}
