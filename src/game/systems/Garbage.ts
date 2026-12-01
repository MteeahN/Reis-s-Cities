import { getBuilding } from '../data/buildings';
import { ZoneType } from '../data/zones';
import type { PlacedBuilding } from '../entities/building/BuildingRegistry';

/** Garbage a resident throws away a day (t): about 1.2 kg. */
export const GARBAGE_PER_RESIDENT = 0.0012;
/** Per worker a day (t); industry makes three times as much. */
export const GARBAGE_PER_WORKER = 0.0008;

export interface GarbageStats {
  /** Tons a day the city throws away (collected or not). */
  produced: number;
  /** Tons a day picked up by collection (within a depot's reach). */
  collected: number;
  /** Tons a day the city can get rid of (compactors, landfills with room, incinerators). */
  capacity: number;
  /** Share of collected garbage that can be disposed of now (1: all). */
  ratio: number;
  /** Landfills: tons in them and how much they hold. */
  landfillUsed: number;
  landfillSize: number;
}

/** What a building throws away a day (t). */
export function garbageOf(b: PlacedBuilding): number {
  if (b.state !== 'active') return 0;
  const def = getBuilding(b.defId);
  if (def.residents > 0) return b.occupants * GARBAGE_PER_RESIDENT;
  if (def.workers > 0) return b.occupants * GARBAGE_PER_WORKER * (b.zone === ZoneType.Industrial ? 3 : 1);
  return 0;
}

/**
 * The city's garbage: homes and workplaces throw it away; collection depots
 * pick it up within their reach (service coverage); it must then go
 * somewhere: a depot's own compactor takes a little, a landfill a lot until
 * it is full, an incinerator burns it for good. When disposal falls short,
 * collection stalls: only that share of the buildings gets picked up (the
 * same buildings each day, so the problem shows in one place, not
 * everywhere at random).
 */
export class GarbageModel {
  /** Tons in each landfill (by building id). */
  readonly fill = new Map<number, number>();
  stats: GarbageStats = { produced: 0, collected: 0, capacity: 0, ratio: 1, landfillUsed: 0, landfillSize: 0 };

  /**
   * One step of `days` game days.
   * @param collected whether a depot's reach covers this building
   */
  update(buildings: Iterable<PlacedBuilding>, collected: (b: PlacedBuilding) => boolean, days: number): void {
    let produced = 0;
    let picked = 0;
    let capacity = 0;
    let landfillUsed = 0;
    let landfillSize = 0;
    const sites: { b: PlacedBuilding; room: number; rate: number }[] = [];
    for (const b of buildings) {
      const g = garbageOf(b);
      produced += g;
      if (g > 0 && collected(b)) picked += g;
      const spec = getBuilding(b.defId).garbage;
      if (!spec || b.state !== 'active') continue;
      if (spec.storage) {
        const used = this.fill.get(b.id) ?? 0;
        landfillUsed += used;
        landfillSize += spec.storage;
        const room = Math.max(0, spec.storage - used);
        if (room > 0) sites.push({ b, room, rate: spec.rate });
        capacity += room > 0 ? spec.rate : 0;
      } else capacity += spec.rate;
    }
    const ratio = picked > 0 ? Math.min(1, capacity / picked) : 1;
    // Landfills take what the compactors and incinerators do not, shared by their rate.
    const burnt = capacity - sites.reduce((s, x) => s + x.rate, 0);
    const toLandfill = Math.max(0, picked * ratio - burnt) * days;
    const rates = sites.reduce((s, x) => s + x.rate, 0);
    for (const s of sites) {
      if (toLandfill <= 0 || rates <= 0) break;
      const put = Math.min(s.room, (toLandfill * s.rate) / rates);
      this.fill.set(s.b.id, (this.fill.get(s.b.id) ?? 0) + put);
    }
    this.stats = { produced, collected: picked, capacity, ratio, landfillUsed, landfillSize };
  }

  /** Is this building's garbage picked up and taken away (reach and disposal both)? */
  isCollected(b: PlacedBuilding, inReach: boolean): boolean {
    if (!inReach) return false;
    if (this.stats.ratio >= 1) return true;
    // The same share of buildings every day: a stable hash of the id.
    const h = (((b.id * 2654435761) >>> 0) % 1000) / 1000;
    return h < this.stats.ratio;
  }

  /** Drops what was kept for removed buildings. */
  forget(id: number): void {
    this.fill.delete(id);
  }
}
