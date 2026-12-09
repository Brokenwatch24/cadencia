// Extrae los textos visibles de la interfaz (escritos en español en el código) para traducirlos.
// Recorre src/, shared/ y server/ con el parser de rolldown (oxc) y escribe src/i18n/textos.json:
// la lista de textos y de patrones con huecos ({0}, {1}…) que salen de las plantillas `...${x}...`.
//
// Uso: node scripts/i18n/extraer.mjs           → actualiza textos.json
//      node scripts/i18n/extraer.mjs --check   → falla si falta alguna traducción en en.json o zh.json
import fs from 'node:fs';
import path from 'node:path';
import { parseAst } from 'rolldown/parseAst';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const DIRS = ['src', 'shared', 'server'];
// textos que no son interfaz: descripciones para Claude (MCP), el propio diccionario, el render del video
const SKIP_FILES = [/server[\\/]mcp\.ts$/, /src[\\/]i18n[\\/]/, /\.d\.ts$/];
const SKIP_ATTRS = new Set(['className', 'style', 'key', 'href', 'src', 'type', 'id', 'd', 'viewBox', 'fill', 'stroke', 'accept', 'rel', 'target', 'name', 'value', 'defaultValue', 'htmlFor', 'role', 'inputMode', 'autoComplete', 'lang', 'translate', 'data-no-i18n']);
const SKIP_CALLS = new Set(['require', 'import', 'join', 'resolve', 'readFileSync', 'writeFileSync', 'existsSync', 'spawn', 'execFile', 'get', 'post', 'put', 'del', 'fetch', 'querySelector', 'querySelectorAll', 'getElementById', 'createElement', 'addEventListener', 'removeEventListener', 'getItem', 'setItem', 'log', 'warn', 'debug', 'test', 'match', 'replace', 'split', 'startsWith', 'endsWith', 'includes', 'padStart', 'toLocaleString', 'toLocaleTimeString', 'set', 'type', 'sendFile', 'static', 'use', 'on', 'once', 'emit', 'run']);

const ACCENT = /[áéíóúñüÁÉÍÓÚÑÜ¿¡]/;
const CODEY = /^[#.\-/@:]|=>|\b(px|rem|vh|vw|rgba?|hsla?|var|calc|url)\(|^\d|[{}<>]|\.(tsx?|json|mp4|png|wav|py|cube|estilo)$|^https?:|\\[nrt]/;

/** ¿Parece un texto para personas (en español)? */
function human(s) {
  const t = s.trim();
  if (t.length < 2 || !/[a-záéíóúñ]/i.test(t)) return false;
  if (CODEY.test(t)) return false;
  if (ACCENT.test(t)) return true;
  if (/^[a-z0-9_-]+$/.test(t)) return false; // identificadores
  if (/^[A-Za-z]+(?:[A-Z][a-z]+)+$/.test(t)) return false; // camelCase / PascalCase
  if (/\s/.test(t)) return /[a-záéíóúñ]{2,}\s+[a-záéíóúñ]/i.test(t);
  return /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+$/.test(t); // palabra con mayúscula: «Cara», «Música»
}

const norm = (s) => s.replace(/\s+/g, ' ').trim();

function files(dir) {
  const out = [];
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) out.push(...files(p));
    else if (/\.(ts|tsx|cjs|mjs)$/.test(f.name) && !SKIP_FILES.some((r) => r.test(p))) out.push(p);
  }
  return out;
}

/** JSX: React junta las líneas de texto recortando sangrías */
function jsxText(raw) {
  const lines = raw.split(/\r?\n/);
  return lines
    .map((l, i) => (i === 0 ? l.replace(/\s+$/, '') : i === lines.length - 1 ? l.replace(/^\s+/, '') : l.trim()))
    .filter((l, i) => l.length || i === 0 || i === lines.length - 1)
    .join(' ');
}

const found = new Map(); // texto → archivos

function add(text, file) {
  const t = norm(text);
  if (!t) return;
  if (!found.has(t)) found.set(t, new Set());
  found.get(t).add(path.relative(ROOT, file).replace(/\\/g, '/'));
}

function walk(node, file, parent, parentKey) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) return node.forEach((n) => walk(n, file, parent, parentKey));
  switch (node.type) {
    case 'ImportDeclaration':
    case 'ExportAllDeclaration':
    case 'TSTypeAnnotation':
    case 'TSTypeAliasDeclaration':
    case 'TSInterfaceDeclaration':
    case 'TSLiteralType':
      return;
    case 'VariableDeclarator':
      // instrucciones para Claude: no se muestran en la interfaz
      if (['SYSTEM', 'LANG_RULE'].includes(node.id?.name)) return;
      break;
    case 'JSXAttribute':
      if (SKIP_ATTRS.has(node.name?.name)) return;
      break;
    case 'Property':
      // las claves de objeto no se muestran; los valores sí
      walk(node.value, file, node, 'value');
      return;
    case 'CallExpression': {
      const callee = node.callee;
      const name = callee?.type === 'Identifier' ? callee.name : callee?.type === 'MemberExpression' ? callee.property?.name : undefined;
      if (name && SKIP_CALLS.has(name)) return;
      break;
    }
    case 'MemberExpression':
      if (node.computed) walk(node.object, file, node, 'object');
      else walk(node.object, file, node, 'object');
      if (node.computed) walk(node.property, file, node, 'property');
      return;
    case 'BinaryExpression':
      // comparaciones (x === 'Algo') no son textos visibles
      if (['===', '!==', '==', '!='].includes(node.operator)) return;
      break;
    case 'JSXText': {
      const t = jsxText(node.value);
      if (/[a-záéíóúñ]/i.test(t) && (human(t) || /[a-záéíóúñ]{3,}/i.test(t))) add(t, file);
      return;
    }
    case 'Literal':
      if (typeof node.value === 'string' && human(node.value)) add(node.value, file);
      return;
    case 'TemplateLiteral': {
      const quasis = node.quasis.map((q) => q.value.cooked ?? q.value.raw);
      const literal = quasis.join(' ');
      if (human(literal) && /[a-záéíóúñ]{3,}/i.test(literal)) {
        let pat = '';
        quasis.forEach((q, i) => {
          pat += q;
          if (i < node.expressions.length) pat += `{${i}}`;
        });
        // un hueco solo (`${x}`) o un texto sin huecos no es patrón
        if (node.expressions.length && norm(pat).replace(/\{\d+\}/g, '').trim().length > 1) add(pat, file);
        else if (!node.expressions.length) add(pat, file);
      }
      node.expressions.forEach((e) => walk(e, file, node, 'expressions'));
      return;
    }
  }
  for (const k of Object.keys(node)) {
    if (k === 'start' || k === 'end' || k === 'type') continue;
    const v = node[k];
    if (v && typeof v === 'object') walk(v, file, node, k);
  }
}

for (const d of DIRS) {
  for (const f of files(path.join(ROOT, d))) {
    const code = fs.readFileSync(f, 'utf8');
    const lang = f.endsWith('x') ? 'tsx' : f.endsWith('.ts') ? 'ts' : 'js';
    let ast;
    try {
      ast = parseAst(code, { lang });
    } catch (e) {
      console.error('No pude leer', f, e.message);
      continue;
    }
    walk(ast, f);
  }
}

const OUT = path.join(ROOT, 'src', 'i18n', 'textos.json');
const list = [...found.keys()].sort((a, b) => a.localeCompare(b, 'es'));

if (process.argv.includes('--check')) {
  let missing = 0;
  for (const lang of ['en', 'zh']) {
    const file = path.join(ROOT, 'src', 'i18n', `${lang}.json`);
    const dict = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    const miss = list.filter((k) => !(k in dict));
    if (miss.length) {
      missing += miss.length;
      console.error(`✗ ${lang}.json: faltan ${miss.length} traducciones, por ejemplo:\n  ${miss.slice(0, 15).join('\n  ')}`);
    } else console.log(`✓ ${lang}.json completo (${list.length} textos)`);
  }
  process.exit(missing ? 1 : 0);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(list, null, 1) + '\n');
console.log(`${list.length} textos (${list.filter((x) => /\{\d+\}/.test(x)).length} con huecos) → ${path.relative(ROOT, OUT)}`);
