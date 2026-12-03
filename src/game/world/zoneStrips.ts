import { CELL_SIZE, GRID_CELLS } from '../core/config';
import { getRoadType } from '../data/roads';
import type { RoadEdge, RoadGraph } from '../entities/road/RoadGraph';

/** Rows of zone lots along each side of a road (as deep as the zoneable land, ZoneMap). */
export const STRIP_ROWS = 4;

/** One zone lot drawn along a road: its corners (turned with the road) and the cell it stands for. */
export interface ZoneLot {
  /** Corners (x, z) in order around the lot. */
  corners: [number, number][];
  /** Grid cell under the lot's centre: its zone, zoning and building are the lot's. */
  cell: number;
  edge: number;
}

/**
 * The zoning grid as it is drawn: along each zoneable road, both sides, lots
 * one cell wide following the road's direction (turned with a diagonal road,
 * bending round a curve), in rows from the kerb back. A lot stands for the
 * grid cell under its centre, so zoning and growth keep working on cells.
 * A lot is left out where it would stand on a road, where another road is
 * nearer (junction corners, roads close together), or where the land under
 * it is not zoneable.
 */
export function buildZoneLots(roads: RoadGraph, isZoneable: (cell: number) => boolean): ZoneLot[] {
  const lots: ZoneLot[] = [];
  const surface = (x: number, z: number, except: number): boolean => {
    const near = roads.nearestEdge(x, z, CELL_SIZE * 3, true, (o) => o.id !== except && !roads.isElevated(o));
    return !!near && near.dist < getRoadType(near.edge.typeId).width / 2 - 0.3;
  };
  for (const e of roads.edges.values()) {
    const type = getRoadType(e.typeId);
    if (!type.zoneable || roads.isElevated(e)) continue;
    const half = type.width / 2;
    for (const slot of slotsAlong(e)) {
      for (const side of [1, -1]) {
        // The lot's two side lines run square to the road where they leave it, so lots along a
        // curve fan out (outside) or narrow (inside) and meet without gaps or overlaps.
        const { a, b } = slot;
        const an = [-a.tz * side, a.tx * side];
        const bn = [-b.tz * side, b.tx * side];
        const nx = -slot.tz * side;
        const nz = slot.tx * side;
        for (let row = 0; row < STRIP_ROWS; row++) {
          const d0 = half + row * CELL_SIZE;
          const d1 = d0 + CELL_SIZE;
          const corners: [number, number][] = [
            [a.x + an[0] * d0, a.z + an[1] * d0],
            [b.x + bn[0] * d0, b.z + bn[1] * d0],
            [b.x + bn[0] * d1, b.z + bn[1] * d1],
            [a.x + an[0] * d1, a.z + an[1] * d1],
          ];
          // Inside a tight bend the side lines cross: no room for a lot this deep.
          const along = (c: [number, number], o: [number, number]) => (c[0] - o[0]) * slot.tx + (c[1] - o[1]) * slot.tz;
          if (along(corners[2], corners[3]) < CELL_SIZE * 0.35) break;
          const cx = slot.x + nx * (d0 + d1) * 0.5;
          const cz = slot.z + nz * (d0 + d1) * 0.5;
          const i = Math.floor(cx / CELL_SIZE);
          const j = Math.floor(cz / CELL_SIZE);
          if (i < 0 || j < 0 || i >= GRID_CELLS || j >= GRID_CELLS) break;
          const cell = j * GRID_CELLS + i;
          // A cell that cannot be zoned (under the road's own edge, say) is skipped; deeper rows still count.
          if (!isZoneable(cell)) {
            if (row === 0) continue;
            break;
          }
          // Another road nearer than this one: the land is that road's frontage.
          const own = roads.nearestEdge(cx, cz, CELL_SIZE * (STRIP_ROWS + 2), true, (o) => !roads.isElevated(o) && getRoadType(o.typeId).zoneable);
          if (own && own.edge.id !== e.id) break;
          if (corners.some(([x, z]) => surface(x, z, e.id))) break;
          lots.push({ corners, cell, edge: e.id });
        }
      }
    }
  }
  return lots;
}

interface Along {
  x: number;
  z: number;
  tx: number;
  tz: number;
}

/**
 * Slot centres every cell along an edge (at the road's centre line), with the
 * road's direction there, and the points (with directions) where the slot
 * begins and ends.
 */
function slotsAlong(e: RoadEdge): (Along & { a: Along; b: Along })[] {
  const flat = slotPoints(e);
  const out: (Along & { a: Along; b: Along })[] = [];
  for (let m = 1; m + 1 < flat.length; m += 2) out.push({ ...flat[m], a: flat[m - 1], b: flat[m + 1] });
  return out;
}

/** Points every half cell along an edge: slot start, centre, end, centre, … */
function slotPoints(e: RoadEdge): Along[] {
  const pts = e.poly.points;
  const out: Along[] = [];
  let total = 0;
  const seg: number[] = [];
  for (let k = 1; k < pts.length; k++) {
    const l = Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z);
    seg.push(l);
    total += l;
  }
  const n = Math.floor(total / CELL_SIZE);
  if (n === 0) return out;
  // Centred along the edge: whole lots, equal leftovers at both ends (by the junctions).
  const start = (total - n * CELL_SIZE) / 2;
  let k = 0;
  let acc = 0;
  for (let m = 0; m <= n * 2; m++) {
    const s = start + (m * CELL_SIZE) / 2;
    while (k < seg.length - 1 && acc + seg[k] < s) acc += seg[k++];
    const t = seg[k] > 0 ? (s - acc) / seg[k] : 0;
    const a = pts[k];
    const b = pts[k + 1];
    const l = seg[k] || 1;
    out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx: (b.x - a.x) / l, tz: (b.z - a.z) / l });
  }
  return out;
}
