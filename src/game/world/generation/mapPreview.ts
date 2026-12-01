import { WATER_LEVEL, WORLD_SIZE } from '../../core/config';
import type { CoverKind, MapKind } from '../../data/maps';
import { TerrainShape } from './TerrainShape';

export interface MapPreview {
  size: number;
  /** RGBA, row by row (north up). */
  pixels: Uint8ClampedArray;
  /** Shares of the playable map, 0–1. */
  land: number;
  forest: number;
  water: number;
  /** Share of land flat enough to build on. */
  flat: number;
}

/** Forest density from which a spot reads as woods (the vegetation scatter fills those densely). */
const WOODS = 0.4;

/**
 * A small top-down picture of a map (same terrain function the game builds
 * the world from) and how much of it is land, woods and water.
 */
export function mapPreview(seed: number, map: MapKind, cover: CoverKind, size = 64): MapPreview {
  const shape = new TerrainShape(seed, map, cover);
  const step = WORLD_SIZE / size;
  const heights = new Float32Array(size * size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) heights[j * size + i] = shape.height((i + 0.5) * step, (j + 0.5) * step);
  const pixels = new Uint8ClampedArray(size * size * 4);
  let water = 0;
  let forest = 0;
  let flat = 0;
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const k = j * size + i;
      const h = heights[k];
      let rgb: [number, number, number];
      if (h < WATER_LEVEL) {
        water++;
        const deep = Math.min(1, (WATER_LEVEL - h) / 6);
        rgb = [52 - deep * 22, 112 - deep * 30, 160 - deep * 20];
      } else {
        const x = (i + 0.5) * step;
        const z = (j + 0.5) * step;
        const hx = heights[j * size + Math.min(size - 1, i + 1)] - h;
        const hz = heights[Math.min(size - 1, j + 1) * size + i] - h;
        const slope = Math.hypot(hx, hz) / step;
        if (slope < 0.12) flat++;
        const woods = shape.forestDensity(x, z) > WOODS;
        if (woods) forest++;
        const t = Math.min(1, Math.max(0, (h - 8) / 70));
        rgb = woods ? [58 - t * 10, 98 - t * 20, 52 - t * 6] : [118 + t * 60, 156 + t * 8, 86 + t * 50];
        if (h < WATER_LEVEL + 1.5) rgb = [196, 186, 140]; // shore
        // Light from the north-west.
        const shade = Math.max(0.72, Math.min(1.2, 1 - (hx + hz) * 0.06));
        rgb = [rgb[0] * shade, rgb[1] * shade, rgb[2] * shade];
      }
      pixels.set([rgb[0], rgb[1], rgb[2], 255], k * 4);
    }
  const n = size * size;
  return { size, pixels, land: 1 - water / n, forest: forest / n, water: water / n, flat: flat / n };
}
