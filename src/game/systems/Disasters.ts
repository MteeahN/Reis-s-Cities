import { CELL_SIZE, GRID_CELLS, WATER_LEVEL } from '../core/config';
import { getBuilding, storeysOf } from '../data/buildings';
import type { PlacedBuilding } from '../entities/building/BuildingRegistry';
import type { City } from './City';

export type DisasterKind = 'fire' | 'earthquake' | 'tornado' | 'meteor' | 'flood';

export interface DisasterDef {
  id: DisasterKind;
  name: string;
  description: string;
}

export const DISASTERS: readonly DisasterDef[] = [
  { id: 'fire', name: 'Yangın', description: 'Tıkladığınız yerin çevresinde binalar tutuşur; itfaiye kapsamı söndürür, yoksa yanıp yıkılırlar.' },
  { id: 'earthquake', name: 'Deprem', description: 'Merkez üssüne yakın, yüksek binalar daha çok hasar görür: yıkılanlar boşalır, bazıları tutuşur.' },
  { id: 'tornado', name: 'Kasırga', description: 'Tıkladığınız yerden geçen bir hortum, yolundaki binaları, ağaçları ve süsleri söker.' },
  { id: 'meteor', name: 'Göktaşı', description: 'Birkaç saniye sonra düşer: krater açar, çevresini yıkar ve tutuşturur.' },
  { id: 'flood', name: 'Sel', description: 'Su kıyısındaki alçak yerleri su basar: oradaki evler ve iş yerleri boşalır.' },
];

/** A disaster still playing out (for the renderer and the moving / falling ones). */
export interface ActiveDisaster {
  id: number;
  kind: DisasterKind;
  x: number;
  z: number;
  /** Seconds (of game time) since it started. */
  t: number;
  /** Tornado: heading (radians), and where it is now. */
  dir?: number;
  px?: number;
  pz?: number;
  /** Flood: how high the water rose. */
  level?: number;
  radius: number;
  done: boolean;
}

/** What a disaster did (for the notice). */
export interface DisasterReport {
  destroyed: number;
  damaged: number;
  burning: number;
  evicted: number;
}

const TORNADO_SECONDS = 22;
const TORNADO_SPEED = 26;
const TORNADO_WIDTH = 12;
const METEOR_FALL = 4;
const FLOOD_SECONDS = 24;

/**
 * Disasters: started by the player (the Afetler tool) or, if allowed, at
 * random. Each changes the real city: buildings burn (the usual fire rules
 * then apply), collapse (left empty: residents move out, the ruin is cleared
 * later and the lot grows again), or are wiped away.
 */
export class Disasters {
  readonly active: ActiveDisaster[] = [];
  private nextId = 1;
  private rand: () => number;
  /** Bumped when something starts or ends (the renderer). */
  version = 0;

  constructor(
    private readonly city: City,
    seed = 1,
  ) {
    let s = seed >>> 0 || 1;
    this.rand = () => {
      s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
      s ^= s >>> 12;
      return (s >>> 0) / 4294967296;
    };
  }

  private centre(b: PlacedBuilding): { x: number; z: number } {
    return { x: (b.i + b.w / 2) * CELL_SIZE + (b.ox ?? 0), z: (b.j + b.d / 2) * CELL_SIZE + (b.oz ?? 0) };
  }

  private within(x: number, z: number, r: number): { b: PlacedBuilding; d: number }[] {
    const out: { b: PlacedBuilding; d: number }[] = [];
    for (const b of this.city.buildings.items.values()) {
      const c = this.centre(b);
      const d = Math.hypot(c.x - x, c.z - z) - (Math.max(b.w, b.d) * CELL_SIZE) / 2;
      if (d <= r) out.push({ b, d: Math.max(0, d) });
    }
    return out;
  }

  /** Starts a disaster at (x, z). Returns its report so far, or why it can't start there. */
  start(kind: DisasterKind, x: number, z: number): { report: DisasterReport; error: string | null } {
    const report: DisasterReport = { destroyed: 0, damaged: 0, burning: 0, evicted: 0 };
    if (kind === 'flood' && !this.nearWater(x, z)) return { report, error: 'Sel için bir nehir, göl ya da deniz kıyısına tıklayın' };
    const ev: ActiveDisaster = { id: this.nextId++, kind, x, z, t: 0, radius: 0, done: false };
    if (kind === 'fire') {
      ev.radius = 60;
      for (const { b } of this.within(x, z, ev.radius)) if (this.rand() < 0.55 && this.ignite(b)) report.burning++;
      ev.done = true;
    } else if (kind === 'earthquake') {
      ev.radius = 260;
      for (const { b, d } of this.within(x, z, ev.radius)) {
        const shake = 1 - d / ev.radius;
        const tall = b.zone ? Math.min(1, storeysOf(getBuilding(b.defId)) / 8) : 0.2;
        const p = shake * shake * (0.35 + 0.55 * tall);
        const r = this.rand();
        if (r < p * 0.35 && this.ignite(b)) report.burning++;
        else if (r < p && this.collapse(b, report)) report.damaged++;
      }
    } else if (kind === 'tornado') {
      ev.radius = TORNADO_WIDTH;
      ev.dir = this.rand() * Math.PI * 2;
      ev.px = x;
      ev.pz = z;
    } else if (kind === 'meteor') {
      ev.radius = 40;
    } else if (kind === 'flood') {
      ev.radius = 220;
      ev.level = 7;
      for (const { b } of this.within(x, z, ev.radius)) if (this.lowGround(b, ev.level) && this.collapse(b, report)) report.damaged++;
    }
    this.active.push(ev);
    this.version++;
    return { report, error: null };
  }

  /** Advances moving / falling disasters by `dt` seconds of game time. */
  update(dt: number): DisasterReport | null {
    if (this.active.length === 0) return null;
    let report: DisasterReport | null = null;
    for (const ev of this.active) {
      const before = ev.t;
      ev.t += dt;
      if (ev.kind === 'tornado' && !ev.done) {
        // Wanders a little as it goes.
        ev.dir! += (this.rand() - 0.5) * 0.6 * dt;
        ev.px! += Math.cos(ev.dir!) * TORNADO_SPEED * dt;
        ev.pz! += Math.sin(ev.dir!) * TORNADO_SPEED * dt;
        report ??= { destroyed: 0, damaged: 0, burning: 0, evicted: 0 };
        for (const { b } of this.within(ev.px!, ev.pz!, TORNADO_WIDTH)) if (this.wreck(b, report)) report.destroyed++;
        this.city.clearDisasterArea(ev.px!, ev.pz!, TORNADO_WIDTH);
        if (ev.t >= TORNADO_SECONDS) ev.done = true;
      } else if (ev.kind === 'meteor' && !ev.done && before < METEOR_FALL && ev.t >= METEOR_FALL) {
        report ??= { destroyed: 0, damaged: 0, burning: 0, evicted: 0 };
        for (const { b, d } of this.within(ev.x, ev.z, 110)) {
          if (d <= ev.radius) {
            if (this.wreck(b, report)) report.destroyed++;
          } else if (this.rand() < 0.5 * (1 - d / 110) + 0.1 && this.ignite(b)) report.burning++;
        }
        // The crater after the wreckage is gone (ground under a building is fixed).
        this.city.craterAt(ev.x, ev.z, 30);
        this.city.clearDisasterArea(ev.x, ev.z, ev.radius);
        ev.done = true;
      } else if ((ev.kind === 'earthquake' && ev.t > 4) || (ev.kind === 'flood' && ev.t > FLOOD_SECONDS) || ev.kind === 'fire') ev.done = true;
      else if (ev.kind === 'meteor' && ev.done && ev.t > METEOR_FALL + 3) ev.done = true;
    }
    // Finished ones linger a moment for their visual (meteor dust), then go.
    for (let k = this.active.length - 1; k >= 0; k--) {
      const ev = this.active[k];
      const linger = ev.kind === 'meteor' ? METEOR_FALL + 3 : ev.kind === 'flood' ? FLOOD_SECONDS : ev.kind === 'earthquake' ? 4 : 0;
      if (ev.done && ev.t >= linger) {
        this.active.splice(k, 1);
        this.version++;
      }
    }
    return report;
  }

  /** A random disaster somewhere in the built city (when random disasters are on). */
  startRandom(): { kind: DisasterKind; report: DisasterReport } | null {
    const all = [...this.city.buildings.items.values()].filter((b) => b.state === 'active');
    if (all.length < 20) return null;
    const b = all[Math.floor(this.rand() * all.length)];
    const c = this.centre(b);
    const kinds: DisasterKind[] = ['fire', 'fire', 'earthquake', 'tornado', 'flood', 'meteor'];
    for (let k = 0; k < 6; k++) {
      const kind = kinds[Math.floor(this.rand() * kinds.length)];
      const r = this.start(kind, c.x, c.z);
      if (!r.error) return { kind, report: r.report };
    }
    return null;
  }

  /** A grown building catches fire (the fire rules do the rest). */
  private ignite(b: PlacedBuilding): boolean {
    if (!b.zone || b.state !== 'active') return false;
    b.burnTicks = 0;
    this.city.buildings.replace(b.id, { state: 'burning' });
    return true;
  }

  /** A grown building is wrecked: empty, its people gone; the ruin is cleared later. */
  private collapse(b: PlacedBuilding, report: DisasterReport): boolean {
    if (!b.zone || b.state === 'abandoned') return false;
    report.evicted += this.city.population.evict(b.id);
    b.occupants = 0;
    this.city.buildings.replace(b.id, { state: 'abandoned' });
    return true;
  }

  /** Any building wiped away. */
  private wreck(b: PlacedBuilding, report: DisasterReport): boolean {
    report.evicted += this.city.population.evict(b.id);
    this.city.wreckBuilding(b.id);
    return true;
  }

  private nearWater(x: number, z: number): boolean {
    const g = this.city.world.grid;
    const ci = Math.floor(x / CELL_SIZE);
    const cj = Math.floor(z / CELL_SIZE);
    for (let j = cj - 12; j <= cj + 12; j++) for (let i = ci - 12; i <= ci + 12; i++) if (i >= 0 && j >= 0 && i < GRID_CELLS && j < GRID_CELLS && g.isWater(i, j)) return true;
    return false;
  }

  /** The building stands on ground the risen water covers. */
  private lowGround(b: PlacedBuilding, rise: number): boolean {
    const h = (b.seat?.y ?? b.baseY) - 0.2;
    return h < WATER_LEVEL + rise;
  }
}
