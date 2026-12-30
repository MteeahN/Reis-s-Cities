import { tr } from '../../i18n';

/** Crops a field can be sown with (index = crop id; 0 is "no field"). */
export interface CropDef {
  id: number;
  key: string;
  name: string;
  /** Game days from sowing to harvest (fully tended, average soil). */
  days: number;
  /** Tons harvested per cell (8 × 8 m) on average soil. */
  yield: number;
  /** Sale price per ton. */
  price: number;
  /** Colours: young plants and ripe crop. */
  young: string;
  ripe: string;
  /** Plant height when ripe (m). */
  height: number;
}

export const CROPS: readonly CropDef[] = [
  { id: 0, key: 'none', name: tr('Boş'), days: 1, yield: 0, price: 0, young: '#6b5137', ripe: '#6b5137', height: 0 },
  { id: 1, key: 'wheat', name: tr('Buğday'), days: 6, yield: 2.2, price: 40, young: '#7fae4a', ripe: '#d9b44a', height: 0.9 },
  { id: 2, key: 'corn', name: tr('Mısır'), days: 8, yield: 3, price: 36, young: '#5f9a3c', ripe: '#b9a24a', height: 2.2 },
  { id: 3, key: 'sunflower', name: tr('Ayçiçeği'), days: 7, yield: 1.5, price: 70, young: '#6aa043', ripe: '#f0c419', height: 1.6 },
  { id: 4, key: 'vegetables', name: tr('Sebze'), days: 4, yield: 1.6, price: 55, young: '#7cc05a', ripe: '#4f9a3a', height: 0.45 },
  { id: 5, key: 'lavender', name: tr('Lavanta'), days: 9, yield: 0.9, price: 150, young: '#7d9a6a', ripe: '#8e6bbf', height: 0.6 },
  { id: 6, key: 'vineyard', name: tr('Bağ'), days: 12, yield: 1.4, price: 130, young: '#6f9a4a', ripe: '#5a3a6e', height: 1.4 },
];

export const getCrop = (id: number): CropDef => CROPS[id] ?? CROPS[0];

/** A farmhouse tends fields within this many cells of it… */
export const FARM_RADIUS = 12;
/** …up to this many field cells when fully staffed. */
export const FIELD_CELLS_PER_FARM = 96;
/** Plowing price per cell. */
export const PLOW_COST = 20;
/** Fields only on ground flatter than this (rise per run). */
export const MAX_FIELD_SLOPE = 0.2;
export const FARMHOUSE_ID = 'farmhouse';
