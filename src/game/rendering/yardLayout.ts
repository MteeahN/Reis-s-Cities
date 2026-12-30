import { CELL_SIZE, GRID_CELLS } from '../core/config';
import { getProp, PAINT_RES, PAINT_STEP } from '../data/decor';
import type { Courtyard } from '../simulation/Courtyards';
import { hash2 } from '../world/generation/rng';

export interface YardLayout {
  /** Ground paint: texel index and paint id. */
  paint: [number, number][];
  props: { defId: string; x: number; z: number; rot: number }[];
}

const LAWN = 6;
const GRAVEL = 4;
const STONE = 1;
const TILE = 2;
const SAND = 5;

/** The walk runs round the yard, this far (m) from its edge. */
const WALK_IN = 2.6;
const WALK_OUT = 4.8;

/**
 * How a shared yard is laid out, always the same for the same yard: a walk
 * all round, a small square in the middle (a fountain, a gazebo, a pergola)
 * with paths out to the walk, a sand playground among homes, benches along
 * the walk, lamps and trees on the lawn.
 */
export function layoutYard(yard: Courtyard): YardLayout {
  const inside = new Set(yard.cells);
  /** Distance (m) from a point in the yard to its edge (capped at three cells). */
  const edge = (x: number, z: number): { d: number; nx: number; nz: number } => {
    const ci = Math.floor(x / CELL_SIZE);
    const cj = Math.floor(z / CELL_SIZE);
    let best = { d: CELL_SIZE * 3, nx: 0, nz: 1 };
    for (let j = cj - 3; j <= cj + 3; j++) {
      for (let i = ci - 3; i <= ci + 3; i++) {
        if (inside.has(j * GRID_CELLS + i)) continue;
        const dx = x - Math.max(i * CELL_SIZE, Math.min((i + 1) * CELL_SIZE, x));
        const dz = z - Math.max(j * CELL_SIZE, Math.min((j + 1) * CELL_SIZE, z));
        const d = Math.hypot(dx, dz);
        // (nx, nz): from the edge into the yard.
        if (d < best.d) best = { d, nx: dx / (d || 1), nz: dz / (d || 1) };
      }
    }
    return best;
  };

  const garden = yard.kind === 'garden';
  const walk = garden ? (hash2(yard.id, 3, 71) < 0.5 ? GRAVEL : STONE) : STONE;
  const paint = new Map<number, number>();
  const spots: { x: number; z: number; d: number; nx: number; nz: number; r: number }[] = [];
  const perCell = CELL_SIZE / PAINT_STEP;
  for (const k of yard.cells) {
    const ti = (k % GRID_CELLS) * perCell;
    const tj = Math.floor(k / GRID_CELLS) * perCell;
    for (let b = 0; b < perCell; b++) {
      for (let a = 0; a < perCell; a++) {
        const x = (ti + a + 0.5) * PAINT_STEP;
        const z = (tj + b + 0.5) * PAINT_STEP;
        const e = edge(x, z);
        const onWalk = e.d >= WALK_IN && e.d < WALK_OUT;
        // Shops and offices: a paved square with green at its edge.
        paint.set((tj + b) * PAINT_RES + ti + a, onWalk ? walk : garden || e.d < WALK_IN ? LAWN : TILE);
        spots.push({ x, z, ...e, r: hash2(ti + a, tj + b, yard.id + 17) });
      }
    }
  }

  const props: YardLayout['props'] = [];
  const free = (x: number, z: number, radius: number) => props.every((p) => Math.hypot(p.x - x, p.z - z) >= radius + getProp(p.defId).radius);
  const add = (defId: string, x: number, z: number, rot: number): boolean => {
    if (!free(x, z, getProp(defId).radius)) return false;
    props.push({ defId, x, z, rot });
    return true;
  };
  const texel = (x: number, z: number) => Math.floor(z / PAINT_STEP) * PAINT_RES + Math.floor(x / PAINT_STEP);
  /** Paved or sanded ground no tree or lamp stands on. */
  const kept = new Set<number>();
  const cover = (x: number, z: number, id: number) => {
    const k = texel(x, z);
    if (!paint.has(k)) return;
    paint.set(k, id);
    kept.add(k);
  };
  const disc = (x: number, z: number, radius: number, id: number) => {
    for (const s of spots) if (Math.hypot(s.x - x, s.z - z) <= radius) cover(s.x, s.z, id);
  };
  const quarter = (r: number) => Math.floor(r * 4) * (Math.PI / 2);

  // The middle: the points furthest from the edge, big pieces first.
  const deep = spots.filter((s) => s.d >= WALK_OUT).sort((a, b) => b.d - a.d || a.r - b.r);
  const pick = hash2(yard.id, 9, 23);
  const big = garden ? (pick < 0.4 ? 'gazebo' : pick < 0.7 ? 'pergola' : 'fountain') : pick < 0.6 ? 'fountain' : 'bandstand';
  const centre = deep[0];
  if (centre) {
    const what = centre.d >= WALK_OUT + getProp(big).radius * 0.8 ? big : garden ? 'birdbath' : 'statue';
    add(what, centre.x, centre.z, quarter(centre.r));
    // Paths from the middle out to the walk, on all four sides.
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let t = 0; t < 80; t += PAINT_STEP) {
        const x = centre.x + dx * t;
        const z = centre.z + dz * t;
        if (!paint.has(texel(x, z)) || edge(x, z).d < WALK_IN) break;
        cover(x, z, walk);
        // (two texels wide: the walks are about three metres)
        cover(x + dz * PAINT_STEP, z + dx * PAINT_STEP, walk);
      }
    }
    if (what === big) disc(centre.x, centre.z, getProp(big).radius + 2.4, garden ? STONE : TILE);
  }
  if (garden && centre && yard.cells.length >= 12) {
    // The playground: a round of sand on the lawn, clear of the middle.
    const at = deep.find((p) => p.d >= WALK_OUT + 4 && Math.hypot(p.x - centre.x, p.z - centre.z) >= 13);
    if (at) {
      disc(at.x, at.z, 5.6, SAND);
      ['slide', 'swing', 'sandbox'].forEach((id, n) => {
        const t = (n / 3) * Math.PI * 2 + at.r;
        add(id, at.x + Math.cos(t) * 2.9, at.z + Math.sin(t) * 2.9, -t + Math.PI / 2);
      });
    } else for (const s of deep) if (s.d >= WALK_OUT + 1 && !kept.has(texel(s.x, s.z)) && add('slide', s.x, s.z, quarter(s.r))) break;
  }
  if (!garden) {
    let tables = Math.min(6, Math.round(yard.cells.length / 8));
    for (const s of deep) if (tables > 0 && s.d < WALK_OUT + 6 && !kept.has(texel(s.x, s.z)) && add('cafe_set', s.x, s.z, quarter(s.r))) tables--;
  }

  // Along the walk and on the lawn, in a scattered but fixed order.
  const order = [...spots].sort((a, b) => a.r - b.r);
  let benches = Math.max(1, Math.round(yard.cells.length / 6));
  let lamps = Math.max(1, Math.round(yard.cells.length / 8));
  let trees = Math.round(yard.cells.length * (garden ? 0.55 : 0.3));
  let beds = Math.max(1, Math.round(yard.cells.length / 7));
  for (const s of order) {
    const rot = Math.atan2(s.nx, s.nz);
    if (s.d < WALK_IN) {
      // Between the walls and the walk: benches looking at the yard, flower beds.
      if (s.d < 0.9) continue;
      if (benches > 0 && add('bench', s.x, s.z, rot)) benches--;
      else if (beds > 0 && add('flowerbed', s.x, s.z, rot)) beds--;
    } else if (s.d >= WALK_OUT && !kept.has(texel(s.x, s.z))) {
      if (lamps > 0 && s.d < WALK_OUT + 1.6 && add('garden_lamp', s.x, s.z, 0)) lamps--;
      else if (trees > 0 && s.d >= WALK_OUT + 0.8 && add('garden_tree', s.x, s.z, s.r * Math.PI * 2)) trees--;
    }
  }
  // A narrow yard has no lawn inside its walk: a few slim trees by the walls instead.
  if (deep.length === 0) for (const s of order) if (trees > 0 && s.d >= 1 && s.d < WALK_IN && add('cypress', s.x, s.z, 0)) trees -= 2;
  return { paint: [...paint], props };
}
