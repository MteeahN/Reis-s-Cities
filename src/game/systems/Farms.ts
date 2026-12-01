import { CELL_SIZE, GRID_CELLS } from '../core/config';
import { FARM_RADIUS, FIELD_CELLS_PER_FARM, getCrop } from '../data/farm';

export interface Farmhouse {
  /** Cell at the farmhouse's centre. */
  ci: number;
  cj: number;
  /** Staffing 0–1 (workers present / jobs). */
  staff: number;
}

export interface FarmStats {
  fields: number;
  /** Fields a farmhouse tends. */
  tended: number;
  /** Expected sales per day at today's rates (₺). */
  dailyIncome: number;
  /** Harvested so far today and in all. */
  harvestsToday: number;
  tonsTotal: number;
}

export interface FarmSave {
  /** Run-length pairs of crop ids. */
  crop: number[];
  /** Growth per field cell (0–255), in cell order. */
  growth: number[];
  tonsTotal: number;
}

/**
 * Fields and their crops. A field grows only when a staffed farmhouse is
 * near (each tends up to FIELD_CELLS_PER_FARM cells, fewer when short of
 * workers); its pace and yield follow the soil's fertility. A ripe field is
 * harvested and sown again. Sales are paid as the crops grow (the city's
 * daily cash flow), so the budget shows farming like any other income.
 */
export class Farms {
  readonly crop = new Uint8Array(GRID_CELLS * GRID_CELLS);
  readonly growth = new Float32Array(GRID_CELLS * GRID_CELLS);
  /** Share of full care each field gets (0: no farmhouse near). */
  readonly care = new Float32Array(GRID_CELLS * GRID_CELLS);
  /** Bumped on every change, for the renderer. */
  version = 0;
  stats: FarmStats = { fields: 0, tended: 0, dailyIncome: 0, harvestsToday: 0, tonsTotal: 0 };
  private dayHarvests = 0;
  private dayClock = 0;

  /** Sows cells with a crop (0 clears them). Returns how many changed. */
  set(cells: Iterable<number>, crop: number): number {
    let n = 0;
    for (const k of cells) {
      if (this.crop[k] === crop) continue;
      this.crop[k] = crop;
      this.growth[k] = 0;
      n++;
    }
    if (n) this.version++;
    return n;
  }

  /** Removes the fields on cells taken by something else. */
  clearWhere(taken: (k: number) => boolean): number {
    let n = 0;
    for (let k = 0; k < this.crop.length; k++)
      if (this.crop[k] && taken(k)) {
        this.crop[k] = 0;
        this.growth[k] = 0;
        n++;
      }
    if (n) this.version++;
    return n;
  }

  /** Fields each farmhouse tends: the nearest farmhouse within reach, sharing its capacity. */
  private assignCare(farms: Farmhouse[]): void {
    this.care.fill(0);
    const owner = new Int32Array(this.crop.length).fill(-1);
    const count = new Array(farms.length).fill(0);
    for (let k = 0; k < this.crop.length; k++) {
      if (!this.crop[k]) continue;
      const i = k % GRID_CELLS;
      const j = Math.floor(k / GRID_CELLS);
      let best = -1;
      let bestD = Infinity;
      farms.forEach((f, n) => {
        const d = Math.max(Math.abs(f.ci - i), Math.abs(f.cj - j));
        if (d <= FARM_RADIUS && d < bestD) {
          best = n;
          bestD = d;
        }
      });
      if (best >= 0) {
        owner[k] = best;
        count[best]++;
      }
    }
    for (let k = 0; k < this.crop.length; k++) {
      const o = owner[k];
      if (o < 0) continue;
      this.care[k] = Math.min(1, (FIELD_CELLS_PER_FARM * farms[o].staff) / count[o]);
    }
  }

  /**
   * Grows the fields for `days`; ripe ones are harvested and sown again.
   * `fertility(k)` is the soil's 0.3–1.3 factor. Returns the sales per day.
   */
  update(days: number, farms: Farmhouse[], fertility: (k: number) => number): number {
    this.assignCare(farms);
    let fields = 0;
    let tended = 0;
    let income = 0;
    let changed = false;
    for (let k = 0; k < this.crop.length; k++) {
      const id = this.crop[k];
      if (!id) continue;
      fields++;
      const care = this.care[k];
      if (care <= 0) continue;
      tended++;
      const c = getCrop(id);
      const f = fertility(k);
      const pace = (care * f) / c.days;
      income += pace * c.yield * f * c.price;
      const before = this.growth[k];
      this.growth[k] += pace * days;
      if (this.growth[k] >= 1) {
        this.growth[k] -= 1;
        this.dayHarvests++;
        this.stats.tonsTotal += c.yield * f;
      }
      if (Math.floor(before * 8) !== Math.floor(this.growth[k] * 8)) changed = true;
    }
    this.dayClock += days;
    if (this.dayClock >= 1) {
      this.dayClock -= 1;
      this.stats.harvestsToday = this.dayHarvests;
      this.dayHarvests = 0;
    }
    if (changed) this.version++;
    this.stats = { ...this.stats, fields, tended, dailyIncome: income };
    return income;
  }

  /** Centre of a cell in world metres. */
  static centre(k: number): { x: number; z: number } {
    return { x: ((k % GRID_CELLS) + 0.5) * CELL_SIZE, z: (Math.floor(k / GRID_CELLS) + 0.5) * CELL_SIZE };
  }

  serialize(): FarmSave {
    const crop: number[] = [];
    for (let k = 0; k < this.crop.length; ) {
      const v = this.crop[k];
      let n = 1;
      while (k + n < this.crop.length && this.crop[k + n] === v) n++;
      crop.push(v, n);
      k += n;
    }
    const growth: number[] = [];
    for (let k = 0; k < this.crop.length; k++) if (this.crop[k]) growth.push(Math.round(Math.min(1, this.growth[k]) * 255));
    return { crop, growth, tonsTotal: this.stats.tonsTotal };
  }

  restore(s: FarmSave): void {
    this.crop.fill(0);
    this.growth.fill(0);
    let k = 0;
    for (let p = 0; p + 1 < s.crop.length && k < this.crop.length; p += 2) {
      const v = Math.max(0, Math.min(255, s.crop[p] | 0));
      const n = Math.max(0, s.crop[p + 1] | 0);
      this.crop.fill(v, k, Math.min(this.crop.length, k + n));
      k += n;
    }
    let g = 0;
    for (let c = 0; c < this.crop.length; c++) if (this.crop[c]) this.growth[c] = (s.growth[g++] ?? 0) / 255;
    this.stats.tonsTotal = Number(s.tonsTotal) || 0;
    this.version++;
  }
}
