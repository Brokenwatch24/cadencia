// Idiomas de la interfaz: inglés (por defecto), español y chino.
//
// El código de la interfaz está escrito en español; en lugar de envolver cada texto en t(), una capa de
// traducción observa el DOM y cambia cada texto (y los atributos title/placeholder/aria-label) por su
// traducción del diccionario. Así también se traducen los mensajes que llegan del servidor (avisos,
// historial, pasos de Claude). Lo que es contenido del usuario o del video se marca con
// `data-no-i18n` y no se toca.
//
// Para añadir textos: escríbelos en español en el código, ejecuta `npm run i18n` y añade la traducción
// en en.json y zh.json (`npm run i18n:check` avisa de lo que falte).
import en from './en.json';
import zh from './zh.json';

export type Lang = 'en' | 'es' | 'zh';
export const LANGS: { id: Lang; label: string; locale: string }[] = [
  { id: 'en', label: 'English', locale: 'en-US' },
  { id: 'es', label: 'Español', locale: 'es-ES' },
  { id: 'zh', label: '简体中文', locale: 'zh-CN' },
];

const KEY = 'cadencia.lang';
const DICTS: Record<Exclude<Lang, 'es'>, Record<string, string>> = { en, zh };

function initial(): Lang {
  const saved = localStorage.getItem(KEY) as Lang | null;
  return saved && LANGS.some((l) => l.id === saved) ? saved : 'en';
}

let lang: Lang = initial();
const listeners = new Set<(l: Lang) => void>();

export const getLang = () => lang;
export const locale = () => LANGS.find((l) => l.id === lang)!.locale;

// ---------------- búsqueda ----------------

interface Pattern {
  re: RegExp;
  out: string;
  /** letras fijas del patrón: los más largos (más específicos) se prueban antes */
  weight: number;
}
const patterns: Record<string, { index: Map<string, Pattern[]>; loose: Pattern[] }> = {};
const cache: Record<string, Map<string, string>> = {};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function compile(l: Exclude<Lang, 'es'>) {
  if (patterns[l]) return patterns[l];
  const index = new Map<string, Pattern[]>();
  const loose: Pattern[] = [];
  for (const [src, out] of Object.entries(DICTS[l])) {
    if (!/\{\d+\}/.test(src)) continue;
    const parts = src.split(/\{\d+\}/);
    const order = [...src.matchAll(/\{(\d+)\}/g)].map((m) => Number(m[1]));
    const re = new RegExp('^' + parts.map(escape).join('(.+?)') + '$', 's');
    // el texto de salida usa los huecos por número: se renumeran según el orden en que aparecen
    const p: Pattern = { re, out: out.replace(/\{(\d+)\}/g, (_, n) => `{${order.indexOf(Number(n))}}`), weight: parts.join('').length };
    const head = parts[0].trim().slice(0, 2).toLowerCase();
    if (head.length === 2) {
      if (!index.has(head)) index.set(head, []);
      index.get(head)!.push(p);
    } else loose.push(p);
  }
  const byWeight = (a: Pattern, b: Pattern) => b.weight - a.weight;
  index.forEach((list) => list.sort(byWeight));
  loose.sort(byWeight);
  return (patterns[l] = { index, loose });
}

/** Traducción de un texto (sin espacios al principio ni al final). */
function lookup(s: string, l: Exclude<Lang, 'es'>, depth = 0): string | undefined {
  const dict = DICTS[l];
  if (s in dict) return dict[s];
  // «Máscara elipse»: las piezas en minúscula se buscan también con mayúscula inicial
  const cap = s.charAt(0).toUpperCase() + s.slice(1);
  if (cap !== s && cap in dict) {
    const t = dict[cap];
    return t.charAt(0).toLowerCase() + t.slice(1);
  }
  if (depth > 2) return undefined;
  const { index, loose } = compile(l);
  const cands = [...(index.get(s.slice(0, 2).toLowerCase()) ?? []), ...loose];
  for (const p of cands) {
    const m = p.re.exec(s);
    if (!m) continue;
    return p.out.replace(/\{(\d+)\}/g, (_, n) => {
      const g = m[Number(n) + 1] ?? '';
      return trInner(g, l, depth + 1);
    });
  }
  return undefined;
}

function trInner(s: string, l: Exclude<Lang, 'es'>, depth: number) {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!;
  if (!m[2] || !/[a-záéíóúñ]/i.test(m[2])) return s;
  const t = lookup(m[2], l, depth);
  return t === undefined ? s : m[1] + t + m[3];
}

/** Traduce un texto al idioma actual (si no está en el diccionario, lo deja igual). */
export function tr(s: string): string {
  if (lang === 'es' || !s) return s;
  const c = (cache[lang] ??= new Map());
  const hit = c.get(s);
  if (hit !== undefined) return hit;
  const out = trInner(s, lang, 0);
  if (c.size > 5000) c.clear();
  c.set(s, out);
  return out;
}

// ---------------- traducción del DOM ----------------

const ATTRS = ['title', 'placeholder', 'aria-label'];
/** texto original (en español) y el último que pusimos, por nodo */
const textSrc = new WeakMap<Text, { src: string; put: string }>();
const attrSrc = new WeakMap<Element, Map<string, { src: string; put: string }>>();

const skip = (el: Element | null) => !el || !!el.closest('[data-no-i18n], script, style, textarea, [contenteditable="true"]');
/** en los atributos (placeholder, title…) sí se traducen los campos de texto */
const skipAttrs = (el: Element) => !!el.closest('[data-no-i18n], [contenteditable="true"]');

function doText(n: Text) {
  const v = n.nodeValue ?? '';
  const rec = textSrc.get(n);
  // si el valor es el que pusimos nosotros, no es un texto nuevo
  const src = rec && v === rec.put ? rec.src : v;
  if (skip(n.parentElement)) return;
  const out = tr(src);
  textSrc.set(n, { src, put: out });
  if (out !== v) n.nodeValue = out;
}

function doAttrs(el: Element) {
  if (skipAttrs(el)) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v === null) continue;
    let m = attrSrc.get(el);
    const rec = m?.get(a);
    const src = rec && v === rec.put ? rec.src : v;
    const out = tr(src);
    if (!m) attrSrc.set(el, (m = new Map()));
    m.set(a, { src, put: out });
    if (out !== v) el.setAttribute(a, out);
  }
}

function doTree(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return doText(root as Text);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  doAttrs(el);
  if (el.closest('[data-no-i18n]')) return;
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (n) => (n.nodeType === Node.ELEMENT_NODE && (n as Element).hasAttribute('data-no-i18n') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) doText(n as Text);
    else doAttrs(n as Element);
  }
}

let observer: MutationObserver | null = null;

/** Arranca la traducción automática de la interfaz. */
export function startTranslator() {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang;
  if (observer) return;
  observer = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'characterData') doText(m.target as Text);
      else if (m.type === 'attributes') doAttrs(m.target as Element);
      else m.addedNodes.forEach(doTree);
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  doTree(document.body);
}

/** Cambia el idioma: retraduce lo que hay en pantalla desde el original. */
export function setLang(l: Lang) {
  if (l === lang) return;
  lang = l;
  localStorage.setItem(KEY, l);
  document.documentElement.lang = l === 'zh' ? 'zh-CN' : l;
  doTree(document.body);
  listeners.forEach((f) => f(l));
}

export function onLang(f: (l: Lang) => void) {
  listeners.add(f);
  return () => void listeners.delete(f);
}
