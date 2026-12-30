import { parseSync } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fill, retranslate, retranslateAll, templateKey, tr } from '../../src/i18n';
import { EN } from '../../src/i18n/en';

type Node = { type: string; [k: string]: unknown };
interface Found {
  at: string;
  text: string;
}

/** The source files by path, as text. */
const FILES = import.meta.glob<string>('../../src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });

/** Turkish that is right in every language: people's names, language names, labels translated where they arrive. */
const NOT_TRANSLATED = /[\\/]i18n[\\/]|generateWorld\.ts$|LanguagePicker\.tsx$/;
const NAMES = /const (FIRST|LAST|NAMES|ASCII)\b/;
const TURKISH = /[çğıöşüÇĞİÖŞÜ]/;

/** Every text in the source: those given to tr() and those with Turkish letters that are not. */
function scan(): { keys: Found[]; bare: Found[] } {
  const keys: Found[] = [];
  const bare: Found[] = [];
  for (const [file, code] of Object.entries(FILES)) {
    if (/[\\/]i18n[\\/]/.test(file)) continue;
    const { program } = parseSync(file, code);
    const at = (n: Node) => `${file}:${code.slice(0, n.start as number).split('\n').length}`;
    const quasis = (n: Node) => (n.quasis as { value: { cooked: string } }[]).map((q) => q.value.cooked);
    const isTr = (n: unknown) => (n as Node | undefined)?.type === 'Identifier' && (n as Node).name === 'tr';
    const visit = (n: Node) => {
      if (n.type === 'ImportDeclaration' || n.type.startsWith('TSLiteral')) return;
      if (n.type === 'VariableDeclaration' && NAMES.test(code.slice(n.start as number, (n.start as number) + 40))) return;
      let skip: unknown = null;
      if (n.type === 'CallExpression' && isTr(n.callee)) {
        const arg = (n.arguments as Node[])[0];
        if (arg.type === 'Literal') {
          keys.push({ at: at(n), text: arg.value as string });
          return;
        }
      }
      if (n.type === 'TaggedTemplateExpression' && isTr(n.tag)) {
        skip = n.quasi;
        keys.push({ at: at(n), text: templateKey(quasis(n.quasi as Node)) });
        for (const e of (n.quasi as Node).expressions as Node[]) visit(e);
      }
      const text = n.type === 'Literal' ? n.value : n.type === 'JSXText' ? n.value : n.type === 'TemplateLiteral' ? quasis(n).join('…') : null;
      if (typeof text === 'string' && TURKISH.test(text) && !NOT_TRANSLATED.test(file)) bare.push({ at: at(n), text });
      for (const v of Object.values(n)) {
        if (v === skip || !v || typeof v !== 'object') continue;
        for (const c of Array.isArray(v) ? v : [v]) if (c && typeof (c as Node).type === 'string') visit(c as Node);
      }
    };
    visit(program as unknown as Node);
  }
  return { keys, bare };
}

const numbers = (s: string) => [...new Set([...s.matchAll(/\{(\d+)/g)].map((m) => m[1]))].sort().join();

describe('English texts', () => {
  const { keys, bare } = scan();

  it('finds the texts of the game', () => {
    expect(keys.length).toBeGreaterThan(2000);
  });

  it('every text has an English one', () => {
    expect(keys.filter((k) => EN[k.text] === undefined).map((k) => `${k.at} ${k.text}`)).toEqual([]);
  });

  it('no Turkish text is left out of tr()', () => {
    expect(bare.map((k) => `${k.at} ${k.text}`)).toEqual([]);
  });

  it('English texts keep the values and the spaces at the ends, and hold no Turkish', () => {
    const wrong = Object.entries(EN).filter(([k, e]) => numbers(k) !== numbers(e) || (e !== '' && (k.startsWith(' ') !== e.startsWith(' ') || k.endsWith(' ') !== e.endsWith(' '))) || TURKISH.test(e));
    expect(wrong).toEqual([]);
  });

  it('messages the code recognises by their start or end still match in English', () => {
    expect(EN['Kilitli: {0} nüfusta açılır'].startsWith(EN['Kilitli'])).toBe(true);
    expect(EN['Kilitli: {0} {1} nüfusta açılır'].startsWith(EN['Kilitli'])).toBe(true);
    expect(EN['{0} zaten inşa edildi'].endsWith(EN['zaten inşa edildi'])).toBe(true);
    expect(EN['Satın alınmamış arazi'].startsWith(EN['Satın alınmamış'])).toBe(true);
    expect(EN['Başlangıç: halk başkandan daha fazlasını bekler']).toContain(EN['Başlangıç']);
    expect(EN['Yok — sokağa bağlayın ya da boru döşeyin'].startsWith(EN['Yok'])).toBe(true);
  });
});

describe('Choosing the language', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('is Turkish unless English was chosen', () => {
    expect(tr('Kaydet')).toBe('Kaydet');
    expect(tr`${3} gün kaldı`).toBe('3 gün kaldı');
  });

  it('fills values and picks one or many', () => {
    expect(fill('{0} {0|day|days} of {1}', [1, 'x'])).toBe('1 day of x');
    expect(fill('{0} {0|day|days} of {1}', ['1,200', 'x'])).toBe('1,200 days of x');
  });

  it('gives the catalogues, numbers and dates in English', async () => {
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'reis.lang' ? 'en' : null), setItem: () => {} });
    vi.resetModules();
    const i18n = await import('../../src/i18n');
    const { ZONES } = await import('../../src/game/data/zones');
    const { ROAD_TYPES } = await import('../../src/game/data/roads');
    const { formatGameDate, formatMoney } = await import('../../src/utils/format');
    expect(i18n.LANG).toBe('en');
    expect(i18n.tr('Kaydet')).toBe('Save');
    expect(i18n.tr`%${40}`).toBe('40%');
    expect(ZONES.map((z) => z.name)).toEqual(['Residential', 'Commercial', 'Industrial', 'Office']);
    expect(Object.values(ROAD_TYPES).some((r) => TURKISH.test((r as { name: string }).name))).toBe(false);
    expect(formatMoney(12500)).toBe('₺12,500');
    expect(formatGameDate(0).date).toBe('1 Jan Year 1');
  });

  it('texts kept in a save follow the language, ids and names do not', async () => {
    const save = { id: 'bay', name: 'Kasa yanıyor', metric: 'population', author: 'Emine', factors: [{ label: 'İşsizlik: %70', value: -25 }] };
    const english = { id: 'bay', name: EN['Kasa yanıyor'], metric: 'population', author: 'Emine', factors: [{ label: 'Unemployment: 70%', value: -25 }] };
    expect(retranslateAll(english)).toEqual(save);
    expect(retranslateAll(save)).toEqual(save);
    expect(retranslate('Commute')).toBe('İşe ulaşım');
    vi.stubGlobal('localStorage', { getItem: () => 'en', setItem: () => {} });
    vi.resetModules();
    const i18n = await import('../../src/i18n');
    expect(i18n.retranslateAll(save)).toEqual(english);
    expect(i18n.retranslateAll(english)).toEqual(english);
    expect(i18n.retranslate('Hat 3')).toBe('Line 3');
    expect(i18n.retranslate('Sahil hattım')).toBe('Sahil hattım');
  });
});
