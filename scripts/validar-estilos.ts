// Valida los estilos de la biblioteca en línea (comunidad/estilos/*.estilo). Lo ejecuta GitHub Actions
// en cada propuesta; también se puede correr a mano: npx tsx scripts/validar-estilos.ts
// Sin dependencias del resto del proyecto para que sea rápido en CI.
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.resolve(import.meta.dirname, '..', 'comunidad', 'estilos');
const FORMAT = 'cadencia.estilo'; // = STYLE_FORMAT de shared/styles.ts
const MAX_BYTES = 64 * 1024;
// cosas que nunca deben ir en un estilo: llaves, rutas locales, medios incrustados
const FORBIDDEN: [RegExp, string][] = [
  [/\b(sk|xi|pk|rk)[-_][A-Za-z0-9]{16,}/, 'parece contener una llave de API'],
  [/api[-_]?key|secret|password|contraseña|token/i, 'contiene un campo de llave o contraseña'],
  [/[A-Za-z]:\\\\|\/Users\/|\/home\//, 'contiene una ruta de tu PC'],
  [/data:(video|audio|image)\//, 'incrusta medios (solo se permiten ajustes)'],
];
const COLOR = /^#[0-9a-f]{6}$/i;

let errors = 0;
const ids = new Map<string, string>();
const fail = (file: string, msg: string) => {
  errors++;
  console.error(`✗ ${file}: ${msg}`);
};

const files = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => !f.startsWith('.') && f !== 'README.md') : [];
for (const f of files) {
  const full = path.join(DIR, f);
  if (!f.endsWith('.estilo')) {
    fail(f, 'solo se admiten archivos .estilo en esta carpeta');
    continue;
  }
  if (!/^[a-z0-9][a-z0-9-]*\.estilo$/.test(f)) fail(f, 'el nombre debe ir en minúsculas, sin espacios ni tildes (ej. mi-estilo-ab12.estilo)');
  const raw = fs.readFileSync(full, 'utf8');
  if (Buffer.byteLength(raw) > MAX_BYTES) fail(f, `pesa más de ${MAX_BYTES / 1024} KB`);
  for (const [re, msg] of FORBIDDEN) if (re.test(raw)) fail(f, msg);
  let s: Record<string, unknown>;
  try {
    s = JSON.parse(raw);
  } catch (e) {
    fail(f, `no es JSON válido (${e instanceof Error ? e.message : e})`);
    continue;
  }
  if (s.format !== FORMAT) fail(f, `"format" debe ser "${FORMAT}"`);
  if (typeof s.id !== 'string' || !/^[\w-]{4,40}$/.test(s.id)) fail(f, '"id" falta o no es válido');
  else if (ids.has(s.id)) fail(f, `el id "${s.id}" ya lo usa ${ids.get(s.id)}`);
  else ids.set(s.id, f);
  if (typeof s.name !== 'string' || !s.name.trim() || s.name.length > 60) fail(f, '"name" falta o es demasiado largo (máx. 60)');
  if (s.description !== undefined && (typeof s.description !== 'string' || s.description.length > 400)) fail(f, '"description" demasiado larga (máx. 400)');
  if (typeof s.accent !== 'string' || !COLOR.test(s.accent)) fail(f, '"accent" debe ser un color #rrggbb');
  if (s.builtIn) fail(f, '"builtIn" no puede ir en un estilo de la comunidad');
}

if (!files.length) console.log('No hay estilos que validar.');
else if (errors) {
  console.error(`\n${errors} problema(s). Revisa comunidad/README.md para el formato.`);
  process.exit(1);
} else console.log(`✓ ${files.length} estilo(s) válidos.`);
