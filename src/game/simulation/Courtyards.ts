import { CELL_SIZE, GRID_CELLS } from '../core/config';
import type { YardInfo } from '../core/events';
import { ZoneType } from '../data/zones';

const N = GRID_CELLS;

/** Smallest and largest shared yard (cells): a slit between houses is no garden, a whole field is no yard. */
export const MIN_YARD = 3;
export const MAX_YARD = 150;
/** Share of a yard's outline that must be buildings' backs. */
export const YARD_ENCLOSED = 0.75;
/** Buildings needed around a yard. */
const MIN_NEIGHBOURS = 3;

/** The shared inner ground of a city block: no street reaches it, the buildings around it do. */
export interface Courtyard {
  /** Its lowest cell index (steady while the block does not change). */
  id: number;
  /** 'garden' among homes; 'plaza' among shops and offices. */
  kind: 'garden' | 'plaza';
  cells: number[];
  /** Buildings whose lots border it. */
  buildings: number[];
}

export interface YardWorld {
  hasRoad(i: number, j: number): boolean;
  buildingAt(i: number, j: number): number;
  /** Dry, gentle, owned ground that is not a field. */
  isOpenGround(i: number, j: number): boolean;
  /** Zone of a building (0: a service, park or the like). */
  zoneOf(building: number): number;
}

/** What a yard adds to the land value of the buildings around it: 4 for a small one, up to 9. */
export const yardBonus = (cells: number): number => Math.min(9, 4 + cells * 0.2);

/** A yard as the panels show it. */
export const yardInfo = (y: Courtyard | undefined): YardInfo | undefined => y && { kind: y.kind, area: y.cells.length * CELL_SIZE * CELL_SIZE, buildings: y.buildings.length, worth: Math.round(yardBonus(y.cells.length)) };

/**
 * Finds the yards: open ground that no street touches (a lot beside a road is
 * left for a building), closed in by buildings. Industrial blocks have none.
 */
export function findCourtyards(world: YardWorld): Courtyard[] {
  // 1: could be yard ground.
  const open = new Uint8Array(N * N);
  for (let j = 1; j < N - 1; j++) {
    for (let i = 1; i < N - 1; i++) {
      if (world.hasRoad(i, j) || world.buildingAt(i, j) !== 0) continue;
      if (world.hasRoad(i + 1, j) || world.hasRoad(i - 1, j) || world.hasRoad(i, j + 1) || world.hasRoad(i, j - 1)) continue;
      if (world.isOpenGround(i, j)) open[j * N + i] = 1;
    }
  }
  const out: Courtyard[] = [];
  const stack: number[] = [];
  for (let seed = 0; seed < open.length; seed++) {
    if (open[seed] !== 1) continue;
    const cells: number[] = [];
    const around = new Set<number>();
    let sides = 0;
    let closed = 0;
    open[seed] = 2;
    stack.push(seed);
    while (stack.length) {
      const k = stack.pop()!;
      cells.push(k);
      for (const o of [k + 1, k - 1, k + N, k - N]) {
        if (open[o] === 1) {
          open[o] = 2;
          stack.push(o);
        } else if (open[o] === 0) {
          sides++;
          const b = world.buildingAt(o % N, Math.floor(o / N));
          if (b !== 0) {
            closed++;
            around.add(b);
          }
        }
      }
    }
    if (cells.length < MIN_YARD || cells.length > MAX_YARD || around.size < MIN_NEIGHBOURS || closed / sides < YARD_ENCLOSED) continue;
    let homes = 0;
    let work = 0;
    let industry = 0;
    for (const b of around) {
      const z = world.zoneOf(b);
      if (z === ZoneType.Residential) homes++;
      else if (z === ZoneType.Industrial) industry++;
      else if (z) work++;
    }
    if (homes + work === 0 || industry > homes + work) continue;
    cells.sort((a, b) => a - b);
    out.push({ id: cells[0], kind: homes >= work ? 'garden' : 'plaza', cells, buildings: [...around].sort((a, b) => a - b) });
  }
  return out;
}
