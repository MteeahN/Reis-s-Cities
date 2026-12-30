/**
 * Ground paints and decorations (benches, gazebos, fountains…): data only.
 * Both are cosmetic: they cost money and make places look lived-in; they do
 * not change land value, happiness or any other simulation number.
 */
import type { BuildingPart } from './buildings';
import { WORLD_SIZE } from '../core/config';
import { tr } from '../../i18n';

// ---------------------------------------------------------------- ground paint

/** Paint grid: one texel per PAINT_STEP metres. */
export const PAINT_STEP = 2;
export const PAINT_RES = WORLD_SIZE / PAINT_STEP;

export interface PaintDef {
  /** Value stored in the paint grid (1…). */
  id: number;
  key: string;
  name: string;
  /** ₺ per m². */
  price: number;
  /** Swatch colour for the UI. */
  swatch: string;
}

export const PAINTS: readonly PaintDef[] = [
  { id: 1, key: 'stone', name: tr('Parke taşı'), price: 3, swatch: '#9a968e' },
  { id: 2, key: 'tile', name: tr('Karo'), price: 4, swatch: '#d8d1c2' },
  { id: 3, key: 'brick', name: tr('Tuğla'), price: 3, swatch: '#a8452c' },
  { id: 4, key: 'gravel', name: tr('Çakıl'), price: 1, swatch: '#c9b99a' },
  { id: 5, key: 'sand', name: tr('Kum'), price: 1, swatch: '#e6d3a1' },
  { id: 6, key: 'lawn', name: tr('Biçilmiş çim'), price: 1, swatch: '#6fae4a' },
  { id: 7, key: 'wood', name: tr('Ahşap döşeme'), price: 5, swatch: '#9c6b43' },
  { id: 8, key: 'asphalt', name: tr('Asfalt'), price: 2, swatch: '#4a4d52' },
  { id: 9, key: 'marble', name: tr('Mermer'), price: 8, swatch: '#e9e5dc' },
  { id: 10, key: 'terracotta', name: tr('Kiremit karo'), price: 4, swatch: '#c06a3e' },
  { id: 11, key: 'grass_pavers', name: tr('Çim taşı'), price: 3, swatch: '#8fa77a' },
  { id: 12, key: 'mulch', name: tr('Bahçe toprağı'), price: 1, swatch: '#4a3324' },
  { id: 13, key: 'mosaic', name: tr('Mozaik'), price: 9, swatch: '#3f7fb0' },
  { id: 14, key: 'meadow', name: tr('Çiçekli çayır'), price: 2, swatch: '#7aa84e' },
  { id: 15, key: 'cobbles', name: tr('Arnavut kaldırımı'), price: 4, swatch: '#7d776d' },
];

export const getPaint = (id: number): PaintDef | undefined => PAINTS.find((p) => p.id === id);

// ---------------------------------------------------------------- decorations

export type PropGroup = 'rest' | 'garden' | 'water' | 'play' | 'street';

export const PROP_GROUPS: { id: PropGroup; name: string }[] = [
  { id: 'rest', name: tr('Dinlenme') },
  { id: 'garden', name: tr('Bahçe') },
  { id: 'water', name: tr('Su ve anıt') },
  { id: 'play', name: tr('Oyun parkı') },
  { id: 'street', name: tr('Sokak') },
];

export interface PropDef {
  id: string;
  name: string;
  group: PropGroup;
  cost: number;
  /** Space it takes (m): props keep this far from each other, roads and buildings. */
  radius: number;
  /** Model: primitive parts around the origin, base at y = 0, front facing +z. */
  parts: BuildingPart[];
}

type V3 = [number, number, number];
const box = (size: V3, pos: V3, color: string, rot?: V3): BuildingPart => ({ shape: 'box', size, pos, color, ...(rot ? { rot } : {}) });
const cyl = (d: number, h: number, pos: V3, color: string, segments = 10, rot?: V3): BuildingPart => ({ shape: 'cylinder', size: [d, h, d], pos, color, segments, ...(rot ? { rot } : {}) });

const WOOD = '#9c6b43';
const IRON = '#2b2e31';
const STONE = '#c9c3b6';
const GREEN = '#4f7f33';
const LEAF = '#5f9a3c';
const WHITE = '#efece4';
const WATER = '#5aa9c9';

function bench(): BuildingPart[] {
  return [
    box([1.8, 0.08, 0.45], [0, 0.42, 0], WOOD),
    box([1.8, 0.4, 0.06], [0, 0.5, -0.22], WOOD, [-12, 0, 0]),
    ...[-0.75, 0.75].map((x) => box([0.08, 0.42, 0.42], [x, 0, 0], IRON)),
  ];
}

function tree(x: number, z: number, s: number): BuildingPart[] {
  return [cyl(0.25 * s, 1.6 * s, [x, 0, z], '#5a4330', 6), { shape: 'dome', size: [2.2 * s, 1.8 * s, 2.2 * s], pos: [x, 1.4 * s, z], color: LEAF, segments: 8 }];
}

export const PROPS: readonly PropDef[] = [
  { id: 'bench', name: tr('Park bankı'), group: 'rest', cost: 200, radius: 1.2, parts: bench() },
  {
    id: 'bench_pair',
    name: tr('Karşılıklı banklar'),
    group: 'rest',
    cost: 450,
    radius: 2,
    parts: [...bench().map((p) => ({ ...p, pos: [p.pos[0], p.pos[1], p.pos[2] - 1.1] as V3 })), ...bench().map((p) => ({ ...p, pos: [p.pos[0], p.pos[1], -p.pos[2] + 1.1] as V3, rot: p.rot ? ([-p.rot[0], 0, 0] as V3) : undefined })), cyl(0.5, 0.9, [0, 0, 0], IRON, 8)],
  },
  {
    id: 'picnic',
    name: tr('Piknik masası'),
    group: 'rest',
    cost: 260,
    radius: 1.6,
    parts: [box([1.8, 0.07, 0.8], [0, 0.72, 0], WOOD), box([1.8, 0.06, 0.3], [0, 0.42, 0.62], WOOD), box([1.8, 0.06, 0.3], [0, 0.42, -0.62], WOOD), ...[-0.7, 0.7].map((x) => box([0.08, 0.72, 1.5], [x, 0, 0], WOOD))],
  },
  {
    id: 'cafe_set',
    name: tr('Kafe masası ve sandalyeler'),
    group: 'rest',
    cost: 300,
    radius: 1.4,
    parts: [cyl(0.7, 0.04, [0, 0.72, 0], WHITE, 12), cyl(0.06, 0.72, [0, 0, 0], IRON, 6), ...[[-0.7, 0], [0.7, 0]].flatMap(([x, z]) => [box([0.42, 0.05, 0.42], [x, 0.45, z], WOOD), box([0.42, 0.45, 0.05], [x + (x < 0 ? -0.2 : 0.2), 0.45, z], WOOD, [0, 90, 0]), ...[-0.18, 0.18].map((dz) => box([0.04, 0.45, 0.04], [x, 0, z + dz], IRON))]), { shape: 'cone', size: [2.2, 0.6, 2.2], pos: [0, 2.0, 0], color: '#c0392b', segments: 8 }, cyl(0.05, 2.0, [0, 0, 0], '#d0ccc4', 4)],
  },
  { id: 'deckchairs', name: tr('Şezlonglar'), group: 'rest', cost: 160, radius: 1.6, parts: [-0.6, 0.6].flatMap((x) => [box([0.55, 0.06, 1.6], [x, 0.3, 0], '#e9e2cf', [8, 0, 0]), box([0.55, 0.05, 0.6], [x, 0.55, -0.6], '#2f6db5', [-45, 0, 0]), box([0.06, 0.3, 1.4], [x - 0.25, 0, 0], WOOD), box([0.06, 0.3, 1.4], [x + 0.25, 0, 0], WOOD)]) },
  {
    id: 'gazebo',
    name: tr('Çardak'),
    group: 'garden',
    cost: 1500,
    radius: 2.8,
    parts: [cyl(4.2, 0.25, [0, 0, 0], STONE, 8), ...Array.from({ length: 6 }, (_, k) => cyl(0.18, 2.4, [Math.cos((k / 6) * Math.PI * 2) * 1.8, 0.25, Math.sin((k / 6) * Math.PI * 2) * 1.8], WHITE, 6)), { shape: 'cone', size: [4.8, 1.6, 4.8], pos: [0, 2.65, 0], color: '#3f6b5a', segments: 6 }, cyl(0.14, 0.6, [0, 4.25, 0], '#d4b04a', 6), box([1.6, 0.08, 0.4], [0, 0.65, -1.2], WOOD)],
  },
  {
    id: 'pergola',
    name: tr('Sarmaşıklı pergola'),
    group: 'garden',
    cost: 1600,
    radius: 2.6,
    parts: [...[-1.8, 1.8].flatMap((x) => [-1.1, 1.1].map((z) => box([0.2, 2.5, 0.2], [x, 0, z], WHITE))), ...[-1.1, 1.1].map((z) => box([4.2, 0.18, 0.2], [0, 2.5, z], WHITE)), ...[-1.6, -0.8, 0, 0.8, 1.6].map((x) => box([0.12, 0.12, 2.8], [x, 2.68, 0], WOOD)), box([3.6, 0.35, 2.4], [0, 2.8, 0], LEAF)],
  },
  { id: 'flowerbed', name: tr('Çiçek tarhı'), group: 'garden', cost: 120, radius: 1.3, parts: [box([2.2, 0.3, 1.2], [0, 0, 0], STONE), box([2.0, 0.25, 1.0], [0, 0.3, 0], '#5c3a2a'), ...[-0.7, -0.2, 0.3, 0.8].map((x, k) => ({ shape: 'dome', size: [0.5, 0.4, 0.5], pos: [x, 0.5, (k % 2) * 0.3 - 0.15], color: ['#d9483b', '#e0a321', '#c2549b', '#f2f0ea'][k], segments: 6 }) as BuildingPart)] },
  { id: 'hedge', name: tr('Budanmış çit'), group: 'garden', cost: 90, radius: 1.6, parts: [box([3, 1.1, 0.7], [0, 0, 0], GREEN)] },
  { id: 'planter_tree', name: tr('Saksıda ağaç'), group: 'garden', cost: 180, radius: 1, parts: [box([1, 0.6, 1], [0, 0, 0], STONE), ...tree(0, 0, 0.8).map((p) => ({ ...p, pos: [p.pos[0], p.pos[1] + 0.6, p.pos[2]] as V3 }))] },
  { id: 'shed', name: tr('Bahçe kulübesi'), group: 'garden', cost: 1500, radius: 2, parts: [box([2.6, 2, 2], [0, 0, 0], '#8a5a3c'), { shape: 'gable', size: [2.9, 1, 2.3], pos: [0, 2, 0], color: '#5a3a2a' }, box([0.8, 1.6, 0.05], [0.4, 0, 1.01], '#4a3020')] },
  {
    id: 'fountain',
    name: tr('Süs havuzu'),
    group: 'water',
    cost: 2200,
    radius: 2.6,
    parts: [cyl(4.6, 0.55, [0, 0, 0], STONE, 18), cyl(4.0, 0.1, [0, 0.45, 0], WATER, 18), cyl(1.2, 0.9, [0, 0.5, 0], STONE, 10), cyl(1.6, 0.15, [0, 1.4, 0], STONE, 12), cyl(0.3, 0.8, [0, 1.55, 0], STONE, 8)],
  },
  { id: 'statue', name: tr('Heykel'), group: 'water', cost: 1800, radius: 1.3, parts: [box([1.4, 1.2, 1.4], [0, 0, 0], STONE), box([1.2, 0.15, 1.2], [0, 1.2, 0], '#b5ad9e'), cyl(0.5, 1.4, [0, 1.35, 0], '#7a8a7a', 8), { shape: 'dome', size: [0.45, 0.5, 0.45], pos: [0, 2.75, 0], color: '#7a8a7a', segments: 8 }] },
  {
    id: 'bandstand',
    name: tr('Müzik köşkü'),
    group: 'water',
    cost: 5200,
    radius: 3.6,
    parts: [cyl(6.4, 0.8, [0, 0, 0], STONE, 8), ...Array.from({ length: 8 }, (_, k) => cyl(0.2, 2.8, [Math.cos((k / 8) * Math.PI * 2) * 2.8, 0.8, Math.sin((k / 8) * Math.PI * 2) * 2.8], WHITE, 6)), cyl(6.6, 0.25, [0, 3.6, 0], WHITE, 8), { shape: 'dome', size: [6.2, 2, 6.2], pos: [0, 3.85, 0], color: '#3f6b5a', segments: 8 }, cyl(0.12, 0.8, [0, 5.8, 0], '#d4b04a', 6)],
  },
  { id: 'slide', name: tr('Kaydırak'), group: 'play', cost: 900, radius: 2.4, parts: [box([1, 2, 1], [0, 0, -1.2], '#e0a321'), box([1, 0.1, 1], [0, 2, -1.2], '#e0a321'), box([0.7, 0.12, 3], [0, 1, 0.6], '#d9483b', [-35, 0, 0]), box([0.5, 2, 0.1], [0, 0, -1.75], IRON, [15, 0, 0])] },
  { id: 'swing', name: tr('Salıncak'), group: 'play', cost: 800, radius: 2.2, parts: [...[-1.6, 1.6].flatMap((x) => [box([0.12, 2.5, 0.12], [x, 0, -0.6], '#2f6db5', [-12, 0, 0]), box([0.12, 2.5, 0.12], [x, 0, 0.6], '#2f6db5', [12, 0, 0])]), box([3.4, 0.12, 0.12], [0, 2.42, 0], '#2f6db5'), ...[-0.6, 0.6].flatMap((x) => [box([0.03, 1.8, 0.03], [x, 0.6, 0], IRON), box([0.5, 0.05, 0.25], [x, 0.55, 0], '#d9483b')])] },
  { id: 'sandbox', name: tr('Kum havuzu'), group: 'play', cost: 400, radius: 1.8, parts: [box([3, 0.3, 3], [0, 0, 0], WOOD), box([2.7, 0.2, 2.7], [0, 0.12, 0], '#e6d3a1')] },
  { id: 'kiosk', name: tr('Gazete köşkü'), group: 'street', cost: 1100, radius: 1.8, parts: [cyl(2.2, 2.4, [0, 0, 0], '#2f5d4a', 8), { shape: 'cone', size: [2.8, 1, 2.8], pos: [0, 2.4, 0], color: '#2f5d4a', segments: 8 }, box([1.2, 0.8, 0.1], [0, 1.2, 1.1], '#efe3c4')] },
  { id: 'flower_stall', name: tr('Çiçekçi tezgâhı'), group: 'street', cost: 900, radius: 1.8, parts: [box([2.4, 0.9, 1], [0, 0, 0], WOOD), ...[-0.8, 0, 0.8].map((x, k) => ({ shape: 'dome', size: [0.6, 0.5, 0.6], pos: [x, 0.9, 0], color: ['#d9483b', '#e0a321', '#c2549b'][k], segments: 6 }) as BuildingPart), box([2.6, 0.08, 1.4], [0, 2.1, 0], '#c0392b', [8, 0, 0]), ...[-1.1, 1.1].map((x) => box([0.06, 2.1, 0.06], [x, 0, 0.5], IRON))] },
  { id: 'bike_rack', name: tr('Bisiklet parkı'), group: 'street', cost: 150, radius: 1.4, parts: [box([2.4, 0.08, 0.6], [0, 0, 0], '#9aa1a8'), ...[-0.9, -0.3, 0.3, 0.9].map((x) => box([0.06, 0.8, 0.5], [x, 0.08, 0], IRON))] },
  { id: 'garden_tree', name: tr('Bahçe ağacı'), group: 'garden', cost: 200, radius: 2, parts: [cyl(0.35, 2.4, [0, 0, 0], '#5a4330', 6), { shape: 'dome', size: [4.4, 3.4, 4.4], pos: [0, 2, 0], color: LEAF, segments: 20 }, { shape: 'dome', size: [3, 2.2, 3], pos: [0.7, 3.4, 0.4], color: '#74ad4b', segments: 18 }] },
  { id: 'topiary', name: tr('Budanmış top ağaç'), group: 'garden', cost: 140, radius: 0.8, parts: [box([0.8, 0.5, 0.8], [0, 0, 0], STONE), cyl(0.15, 0.6, [0, 0.5, 0], '#5a4330', 6), { shape: 'dome', size: [1.2, 1.4, 1.2], pos: [0, 0.8, 0], color: GREEN, segments: 8 }] },
  { id: 'cypress', name: tr('Selvi'), group: 'garden', cost: 160, radius: 0.9, parts: [cyl(0.25, 0.8, [0, 0, 0], '#5a4330', 6), { shape: 'cone', size: [1.3, 6, 1.3], pos: [0, 0.6, 0], color: '#2f5a2a', segments: 8 }] },
  { id: 'rose_arch', name: tr('Gül kemeri'), group: 'garden', cost: 350, radius: 1.3, parts: [...[-0.9, 0.9].map((x) => box([0.1, 2.3, 0.1], [x, 0, 0], WHITE)), box([1.9, 0.1, 0.4], [0, 2.3, 0], WHITE), ...[-0.9, -0.3, 0.3, 0.9].map((x, k) => ({ shape: 'dome', size: [0.55, 0.5, 0.5], pos: [x, 1.4 + (k % 2) * 0.8, 0], color: k % 2 ? '#c2549b' : '#d9483b', segments: 6 }) as BuildingPart)] },
  { id: 'big_pot', name: tr('Büyük saksı'), group: 'garden', cost: 90, radius: 0.7, parts: [cyl(0.9, 0.7, [0, 0, 0], '#c06a3e', 10), { shape: 'dome', size: [0.95, 0.6, 0.95], pos: [0, 0.7, 0], color: '#6faa48', segments: 8 }, ...[-0.2, 0.2].map((x) => ({ shape: 'dome', size: [0.25, 0.2, 0.25], pos: [x, 1.15, 0.1], color: '#e0a321', segments: 6 }) as BuildingPart)] },
  { id: 'picket_fence', name: tr('Bahçe çiti'), group: 'garden', cost: 60, radius: 1.3, parts: [box([2.6, 0.08, 0.06], [0, 0.35, 0], WHITE), box([2.6, 0.08, 0.06], [0, 0.75, 0], WHITE), ...[-1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2].map((x) => box([0.12, 1, 0.05], [x, 0, 0], WHITE))] },
  { id: 'stone_wall', name: tr('Alçak taş duvar'), group: 'garden', cost: 120, radius: 1.5, parts: [box([3, 0.7, 0.5], [0, 0, 0], '#a89f8c'), box([3.1, 0.1, 0.6], [0, 0.7, 0], STONE)] },
  { id: 'garden_lamp', name: tr('Bahçe feneri'), group: 'street', cost: 180, radius: 0.5, parts: [cyl(0.12, 2.6, [0, 0, 0], IRON, 6), box([0.35, 0.45, 0.35], [0, 2.6, 0], '#f2e6b8'), { shape: 'pyramid', size: [0.5, 0.25, 0.5], pos: [0, 3.05, 0], color: IRON }] },
  { id: 'birdbath', name: tr('Kuş havuzu'), group: 'water', cost: 220, radius: 0.8, parts: [cyl(0.35, 0.8, [0, 0, 0], STONE, 8), cyl(1.1, 0.15, [0, 0.8, 0], STONE, 12), cyl(0.9, 0.05, [0, 0.93, 0], WATER, 12)] },
  { id: 'pond', name: tr('Süs havuzu'), group: 'water', cost: 1400, radius: 2.8, parts: [cyl(5.4, 0.35, [0, 0, 0], STONE, 18), cyl(4.8, 0.1, [0, 0.28, 0], WATER, 18), ...[[-1.2, 0.6], [1, -0.9], [0.3, 1.4]].map(([x, z]) => cyl(0.6, 0.05, [x, 0.35, z], '#4f7f33', 8))] },
  { id: 'stepping_stones', name: tr('Basamak taşları'), group: 'garden', cost: 40, radius: 0.7, parts: [cyl(0.8, 0.08, [-0.3, 0, 0], STONE, 9), cyl(0.6, 0.08, [0.45, 0, 0.3], '#b9b4aa', 9)] },
  { id: 'trash_bin', name: tr('Çöp kutusu'), group: 'street', cost: 60, radius: 0.6, parts: [cyl(0.55, 0.9, [0, 0, 0], '#3c6b45', 10), cyl(0.6, 0.06, [0, 0.9, 0], IRON, 10)] },
];

export const getProp = (id: string): PropDef => {
  const p = PROPS.find((d) => d.id === id);
  if (!p) throw new Error(`Unknown prop: ${id}`);
  return p;
};
export const isPropId = (id: unknown): id is string => PROPS.some((p) => p.id === id);
