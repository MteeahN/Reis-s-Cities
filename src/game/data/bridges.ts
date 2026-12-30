import { tr } from '../../i18n';

/**
 * Bridge models. A road that crosses water is built as one of these: the
 * road deck stays the road (traffic, pedestrians drive on it as before) and
 * the bridge itself — piers, arches, towers, cables — is its own model drawn
 * along the water span. Each kind has the spans it can be built over and what
 * it costs on top of the road's own bridge price.
 */
export type BridgeStyle = 'beam' | 'stone_arch' | 'steel_arch' | 'brooklyn' | 'bosphorus' | 'cable_stayed';

export interface BridgeStyleDef {
  id: BridgeStyle;
  name: string;
  /** What it looks like (and the real bridges of that kind). */
  description: string;
  /** Water span it can be built over (m). */
  minSpan: number;
  maxSpan: number;
  /** Multiplier on the bridge part of the road's cost. */
  costFactor: number;
  /** Must cross in a straight line (towers, arches and cables). */
  straight: boolean;
  /** Population at which it can be built. */
  unlockPopulation: number;
}

export const BRIDGE_STYLES: readonly BridgeStyleDef[] = [
  {
    id: 'beam',
    name: tr('Kiriş köprü'),
    description: tr('Beton ayaklar üzerinde kutu kiriş. Her uzunlukta, en ucuz köprü.'),
    minSpan: 0,
    maxSpan: 320,
    costFactor: 1,
    straight: false,
    unlockPopulation: 0,
  },
  {
    id: 'stone_arch',
    name: tr('Taş kemer köprü'),
    description: tr('Taş ayaklar üzerinde yarım daire kemerler; tarihî taş köprüler gibi.'),
    minSpan: 10,
    maxSpan: 150,
    costFactor: 1.35,
    straight: true,
    unlockPopulation: 0,
  },
  {
    id: 'steel_arch',
    name: tr('Çelik kemer köprü'),
    description: tr('Yolun üstünden geçen çift çelik kemer, askılarla taşınır; uçlarda taş kuleler (Sydney Harbour tarzı).'),
    minSpan: 40,
    maxSpan: 280,
    costFactor: 1.7,
    straight: true,
    unlockPopulation: 1500,
  },
  {
    id: 'brooklyn',
    name: tr('Taş kuleli asma köprü'),
    description: tr('Gotik kemerli iki taş kule, ana kablolar, düşey askılar ve kulelerden yayılan çapraz gergiler (Brooklyn Köprüsü tarzı).'),
    minSpan: 80,
    maxSpan: 420,
    costFactor: 2.1,
    straight: true,
    unlockPopulation: 4000,
  },
  {
    id: 'bosphorus',
    name: tr('Çelik kuleli asma köprü'),
    description: tr('İnce çelik portal kuleler, uzun ana açıklık ve zikzak eğik askılar (İstanbul Boğaz Köprüsü tarzı).'),
    minSpan: 100,
    maxSpan: 480,
    costFactor: 2.3,
    straight: true,
    unlockPopulation: 8000,
  },
  {
    id: 'cable_stayed',
    name: tr('Eğik askılı köprü'),
    description: tr('Ters Y biçimli kulelerden yelpaze gibi açılan gergi kabloları (Yavuz Sultan Selim Köprüsü tarzı).'),
    minSpan: 60,
    maxSpan: 420,
    costFactor: 2,
    straight: true,
    unlockPopulation: 6000,
  },
];

export const isBridgeStyle = (v: unknown): v is BridgeStyle => BRIDGE_STYLES.some((s) => s.id === v);

export function getBridgeStyle(id: BridgeStyle): BridgeStyleDef {
  return BRIDGE_STYLES.find((s) => s.id === id) ?? BRIDGE_STYLES[0];
}

export const isBridgeStyleUnlocked = (s: BridgeStyleDef, population: number) => population >= s.unlockPopulation;

/** Longest water span of any bridge (m). */
export const MAX_SPAN = Math.max(...BRIDGE_STYLES.map((s) => s.maxSpan));
