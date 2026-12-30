import type { Vector3 } from 'three';
import { CELL_SIZE, GRID_CELLS } from '../core/config';
import type { FieldToolState } from '../core/events';
import { MouseButton, type PointerInfo } from '../core/Input';
import { getCrop, PLOW_COST } from '../data/farm';
import type { Tool, ToolContext } from './Tool';
import { LOCALE, tr } from '../../i18n';

/**
 * Fields: drag a rectangle to sow it with the chosen crop (or clear it).
 * Only free, flat, unzoned land takes a field; a farmhouse nearby works it.
 */
export class FieldTool implements Tool {
  readonly id = 'field' as const;
  state: FieldToolState = { crop: 1 };
  private start: { i: number; j: number } | null = null;
  private end: { i: number; j: number } | null = null;

  constructor(private readonly ctx: ToolContext) {}

  setState(patch: Partial<FieldToolState>): void {
    this.state = { ...this.state, ...patch };
    this.ctx.events.emit('fieldTool', { ...this.state });
  }

  activate(): void {
    this.ctx.events.emit('fieldTool', { ...this.state });
  }

  deactivate(): void {
    this.start = null;
    this.ctx.world.terrainMaterial.clearHover();
  }

  private cellAt(g: Vector3): { i: number; j: number } {
    return { i: Math.max(0, Math.min(GRID_CELLS - 1, Math.floor(g.x / CELL_SIZE))), j: Math.max(0, Math.min(GRID_CELLS - 1, Math.floor(g.z / CELL_SIZE))) };
  }

  /** Cells of the dragged rectangle. */
  private cells(): number[] {
    if (!this.start || !this.end) return [];
    const out: number[] = [];
    for (let j = Math.min(this.start.j, this.end.j); j <= Math.max(this.start.j, this.end.j); j++)
      for (let i = Math.min(this.start.i, this.end.i); i <= Math.max(this.start.i, this.end.i); i++) out.push(j * GRID_CELLS + i);
    return out;
  }

  private draw(): void {
    const a = this.start ?? this.end;
    const b = this.end;
    if (!a || !b) return this.ctx.world.terrainMaterial.clearHover();
    const color = this.state.crop === 0 ? 0xff9f7a : 0xe8d27a;
    this.ctx.world.terrainMaterial.setHover(Math.min(a.i, b.i) * CELL_SIZE, Math.min(a.j, b.j) * CELL_SIZE, (Math.max(a.i, b.i) + 1) * CELL_SIZE, (Math.max(a.j, b.j) + 1) * CELL_SIZE, color);
  }

  onPointerDown(p: PointerInfo, ground: Vector3 | null): void {
    if (p.button !== MouseButton.Left || !ground) return;
    this.start = this.cellAt(ground);
    this.end = this.start;
    this.draw();
  }

  onPointerMove(_p: PointerInfo, ground: Vector3 | null): void {
    this.end = ground ? this.cellAt(ground) : this.end;
    this.draw();
  }

  onPointerUp(p: PointerInfo): void {
    if (p.button !== MouseButton.Left || !this.start) return;
    const cells = this.cells();
    this.start = null;
    this.draw();
    const crop = this.state.crop;
    const res = this.ctx.city.plowFields(cells, crop);
    if (res.error) this.ctx.events.emit('toast', { kind: res.error === tr('Yetersiz bütçe') ? 'error' : 'warning', text: res.error });
    else if (res.changed > 0) {
      this.ctx.events.emit('sfx', 'zone');
      this.ctx.events.emit('toast', { kind: 'info', text: crop ? tr`${res.changed} kare ${getCrop(crop).name.toLocaleLowerCase(LOCALE)} ekildi${res.cost ? tr` (₺${res.cost.toLocaleString(LOCALE)}, kare başı ₺${PLOW_COST})` : ''}` : tr`${res.changed} kare tarla kaldırıldı` });
      if (crop && this.ctx.city.farmhouses().length === 0) this.ctx.events.emit('toast', { kind: 'warning', text: tr('Tarlaları ekip biçecek bir Çiftlik Evi kurun (Hizmetler → Çiftlik)') });
    }
  }

  onKey(): boolean {
    return false;
  }

  update(): void {}
}
