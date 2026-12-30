import { EN } from './en';

/**
 * The interface language. Texts are written in Turkish where they are used,
 * wrapped in `tr('…')` or tr`…${x}…`; English is looked up in `en.ts` by the
 * Turkish text (a template's values are `{0}`, `{1}`… there).
 *
 * The language is fixed for the life of the page (many texts sit in module
 * constants), so choosing another one reloads it.
 */
export type Lang = 'tr' | 'en';

export const LANGUAGES: readonly { id: Lang; name: string }[] = [
  { id: 'tr', name: 'Türkçe' },
  { id: 'en', name: 'English' },
];

const KEY = 'reis.lang';

function readLang(): Lang {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === 'en' ? 'en' : 'tr';
  } catch {
    return 'tr'; // (storage blocked: the default language)
  }
}

export const LANG: Lang = readLang();
/** For number, date and letter-case formatting. */
export const LOCALE = LANG === 'en' ? 'en-US' : 'tr-TR';

/** Fills a translated text: `{0}` is a value, `{0|day|days}` picks the word for it (one / many). */
export function fill(text: string, values: readonly unknown[]): string {
  return text.replace(/\{(\d+)(?:\|([^|}]*)\|([^}]*))?\}/g, (_, i: string, one?: string, many?: string) => {
    const v = String(values[Number(i)]);
    return one === undefined ? v : v === '1' ? one : (many ?? '');
  });
}

/** The dictionary key of a template: its fixed parts with `{0}`, `{1}`… between them. */
export const templateKey = (parts: readonly string[]): string => parts.reduce((a, p, i) => (i ? `${a}{${i - 1}}${p}` : p), '');

const keys = new WeakMap<TemplateStringsArray, string>();

/** A text in the chosen language: `tr('Kaydet')` or tr`${n} gün kaldı`. Turkish itself where English is missing. */
export function tr(text: string | TemplateStringsArray, ...values: unknown[]): string {
  if (typeof text === 'string') return LANG === 'tr' ? text : (EN[text] ?? text);
  if (LANG === 'tr') return text.reduce((a, p, i) => (i ? a + String(values[i - 1]) + p : p), '');
  let key = keys.get(text);
  if (key === undefined) keys.set(text, (key = templateKey(text)));
  return fill(EN[key] ?? key, values);
}

/** Remembers the language and reloads the page in it. False if it cannot be remembered. */
export function setLanguage(lang: Lang): boolean {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    return false;
  }
  location.reload();
  return true;
}

/** Texts with a value in them that saves keep. */
const SAVED_TEMPLATES = ['İşsizlik: %{0}', 'Hat {0}', 'Günün meydan okuması ({0})'];
let saved: { exact: Map<string, string>; templates: [RegExp, string][] } | null = null;

/** A text kept in a save, in the language now in use (it may have been saved in the other one). Unknown texts stay. */
export function retranslate(text: string): string {
  if (!saved) {
    const from = (k: string) => (LANG === 'en' ? k : EN[k]);
    const to = (k: string) => (LANG === 'en' ? EN[k] : k);
    saved = {
      // (two Turkish texts can share an English one: the first wins)
      exact: new Map(Object.keys(EN).reverse().map((k) => [from(k), to(k)])),
      templates: SAVED_TEMPLATES.map((k) => [new RegExp(`^${from(k).replace(/[()]/g, '\\$&').replace('{0}', '([\\d.]+)')}$`), to(k)]),
    };
  }
  const exact = saved.exact.get(text);
  if (exact !== undefined) return exact;
  for (const [re, to] of saved.templates) {
    const m = re.exec(text);
    if (m) return fill(to, [m[1]]);
  }
  return text;
}

const TEXT_FIELDS = new Set(['name', 'title', 'text', 'intro', 'description', 'label', 'fork']);

/** `retranslate` for every text field (names, titles, labels…) inside saved data. Ids are left alone. */
export function retranslateAll<T>(data: T): T {
  if (Array.isArray(data)) return data.map(retranslateAll) as T;
  if (!data || typeof data !== 'object') return data;
  return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, typeof v === 'string' ? (TEXT_FIELDS.has(k) ? retranslate(v) : v) : retranslateAll(v)])) as T;
}
