import { CELL_SIZE } from '../core/config';
import { getBuilding } from '../data/buildings';
import { ZoneType } from '../data/zones';
import type { PlacedBuilding } from '../entities/building/BuildingRegistry';
import { residentsOf, type Population } from './Population';

/**
 * Metro: stations are buildings; a line runs in tunnels between its stations
 * in order. Homes within walking distance of a station ride it to work and
 * to the shops, more when the line reaches more of the city's jobs and shops
 * (changing lines at a shared station counts); each line carries at most
 * LINE_CAPACITY riders a day. Riders pay a fare; tunnels cost upkeep per km.
 * Metro trips are taken off the roads like bus trips.
 */
export const METRO_STATION_ID = 'metro_station';
export const METRO_WALK = 420;
/** Tunnel building price per metre. */
export const TUNNEL_COST = 30;
/** Daily upkeep per km of tunnel (trains, staff, power). */
export const METRO_UPKEEP_PER_KM = 70;
export const METRO_FARE = 3;
export const METRO_LINE_CAPACITY = 9000;
const MAX_METRO_SHARE = 0.55;
export const METRO_COLORS = ['#d93636', '#1f6fd1', '#1f9a55', '#e0a321', '#7a3fc2', '#11888a'];

export interface MetroLine {
  id: number;
  name: string;
  color: string;
  /** Station building ids in order. */
  stations: number[];
}

export interface MetroLineStats {
  riders: number;
  capacity: number;
  /** Tunnel length (m). */
  length: number;
  /** Stations still standing and working. */
  active: number;
}

export interface MetroSave {
  lines: MetroLine[];
  nextId: number;
}

type Pos = { x: number; z: number };

export class Metro {
  readonly lines = new Map<number, MetroLine>();
  private nextId = 1;
  private share = new Map<number, number>();
  readonly lineStats = new Map<number, MetroLineStats>();
  ridersPerDay = 0;
  /** Bumped when lines change (for the renderer). */
  version = 0;

  addLine(stations: number[]): MetroLine {
    const id = this.nextId++;
    const line: MetroLine = { id, name: `M${id}`, color: METRO_COLORS[(id - 1) % METRO_COLORS.length], stations: [...stations] };
    this.lines.set(id, line);
    this.version++;
    return line;
  }

  removeLine(id: number): MetroLine | null {
    const l = this.lines.get(id) ?? null;
    if (l) {
      this.lines.delete(id);
      this.version++;
    }
    return l;
  }

  /** Tunnel length of a line through these station positions (m). */
  static length(pos: (Pos | null)[]): number {
    let s = 0;
    for (let k = 1; k < pos.length; k++) {
      const a = pos[k - 1];
      const b = pos[k];
      if (a && b) s += Math.hypot(b.x - a.x, b.z - a.z);
    }
    return s;
  }

  /** Daily upkeep of all tunnels. */
  upkeepPerDay(stationPos: (id: number) => Pos | null): number {
    let m = 0;
    for (const l of this.lines.values()) m += Metro.length(l.stations.map(stationPos));
    return (m / 1000) * METRO_UPKEEP_PER_KM;
  }

  /** Lines sharing a station with this one (changing trains), itself included. */
  private connected(lines: MetroLine[]): number[][] {
    return lines.map((l) => lines.map((o, k) => (o === l || o.stations.some((s) => l.stations.includes(s)) ? k : -1)).filter((k) => k >= 0));
  }

  /**
   * Ridership from the city as it is (see the class note). `stationPos` gives
   * a working station's position (null: gone, not built yet or unstaffed).
   */
  update(buildings: Iterable<PlacedBuilding>, pop: Population, employmentRate: number, stationPos: (id: number) => Pos | null): void {
    this.share.clear();
    this.lineStats.clear();
    this.ridersPerDay = 0;
    const lines = [...this.lines.values()];
    if (lines.length === 0) return;
    const stops = lines.map((l) => l.stations.map(stationPos).filter((p): p is Pos => !!p));
    const near = (k: number, p: Pos) => stops[k].length >= 2 && stops[k].some((s) => Math.hypot(s.x - p.x, s.z - p.z) <= METRO_WALK);
    const groups = this.connected(lines);
    const centre = (b: PlacedBuilding) => ({ x: (b.i + b.w / 2) * CELL_SIZE + (b.ox ?? 0), z: (b.j + b.d / 2) * CELL_SIZE + (b.oz ?? 0) });
    let jobs = 0;
    let shops = 0;
    const jobsNear = new Array(lines.length).fill(0);
    const shopsNear = new Array(lines.length).fill(0);
    const homes: { id: number; p: Pos; trips: number }[] = [];
    for (const b of buildings) {
      if (b.state !== 'active') continue;
      const def = getBuilding(b.defId);
      const p = centre(b);
      const direct = lines.map((_, k) => near(k, p));
      const reach = (into: number[], n: number) => lines.forEach((_, k) => (groups[k].some((o) => direct[o]) ? (into[k] += n) : 0));
      if (def.workers > 0 && b.occupants > 0) {
        jobs += b.occupants;
        reach(jobsNear, b.occupants);
      }
      if (b.zone === ZoneType.Commercial && b.occupants > 0) {
        shops += b.occupants;
        reach(shopsNear, b.occupants);
      }
      if (b.zone === ZoneType.Residential) {
        const hh = pop.households.get(b.id);
        if (hh && residentsOf(hh) > 0) homes.push({ id: b.id, p, trips: hh.ages[2] * employmentRate + residentsOf(hh) * 0.25 });
      }
    }
    const level = lines.map((_, k) => {
      if (stops[k].length < 2) return 0;
      const w = jobs > 0 ? Math.sqrt(Math.min(1, jobsNear[k] / jobs)) : 0;
      const s = shops > 0 ? Math.sqrt(Math.min(1, shopsNear[k] / shops)) : 0;
      return Math.min(MAX_METRO_SHARE, 0.8 * (w * 0.75 + s * 0.25));
    });
    const pick = new Map<number, number>();
    const demand = new Array(lines.length).fill(0);
    for (const h of homes) {
      let best = -1;
      for (let k = 0; k < lines.length; k++) if (level[k] > 0 && near(k, h.p) && (best < 0 || level[k] > level[best])) best = k;
      if (best < 0) continue;
      pick.set(h.id, best);
      demand[best] += 2 * level[best] * h.trips;
    }
    const scale = demand.map((d) => (d > METRO_LINE_CAPACITY ? METRO_LINE_CAPACITY / d : 1));
    for (const [id, k] of pick) this.share.set(id, level[k] * scale[k]);
    lines.forEach((l, k) => {
      const riders = demand[k] * scale[k];
      this.lineStats.set(l.id, { riders, capacity: METRO_LINE_CAPACITY, length: Metro.length(l.stations.map(stationPos)), active: stops[k].length });
      this.ridersPerDay += riders;
    });
  }

  /** Share of a home's trips made by metro (0 when not served). */
  shareOf(buildingId: number): number {
    return this.share.get(buildingId) ?? 0;
  }

  serialize(): MetroSave {
    return { lines: [...this.lines.values()].map((l) => ({ ...l, stations: [...l.stations] })), nextId: this.nextId };
  }

  restore(s: MetroSave): void {
    this.lines.clear();
    for (const l of s.lines) if (Array.isArray(l.stations)) this.lines.set(l.id, { ...l, stations: l.stations.filter((x) => Number.isInteger(x)) });
    this.nextId = Math.max(s.nextId || 1, ...[...this.lines.keys()].map((k) => k + 1));
    this.version++;
  }
}
