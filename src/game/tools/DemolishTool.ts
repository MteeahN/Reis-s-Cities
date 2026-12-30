import type { Vector3 } from 'three';
import { CELL_SIZE } from '../core/config';
import type { DemolishFilter, DemolishTarget } from '../core/events';
import { MouseButton, type PointerInfo } from '../core/Input';
import { getBuilding } from '../data/buildings';
import { getRoadType } from '../data/roads';
import { getProp } from '../data/decor';
import { LINE_TYPES } from '../data/infrastructure';
import { sampleBezier } from '../entities/road/curve';
import { RoadPreview } from './placement/RoadPreview';
import type { Tool, ToolContext } from './Tool';
import { LOCALE, tr } from '../../i18n';

/**
 * Bulldozer: hover highlights a road segment, building, power line or pipe in
 * red, click removes it (refund). A filter limits picking to one kind. With
 * "all", a power line wins over the road under it when the cursor is on the
 * line, and pipes are picked only while they are visible (water view).
 */
/** Reach of the tree filter: every tree this close to the cursor goes (drag to clear a strip). */
const TREE_RADIUS = 5;

export class DemolishTool implements Tool {
  readonly id = 'demolish' as const;
  private readonly preview = new RoadPreview();
  private target: DemolishTarget | null = null;
  private downX = 0;
  private downY = 0;
  filter: DemolishFilter = 'all';
  /** Left button held with the tree filter: trees fall as the cursor passes. */
  private felling = false;

  constructor(private readonly ctx: ToolContext) {
    ctx.overlay.add(this.preview.group);
  }

  activate(): void {
    this.applyLayer();
  }

  setFilter(f: DemolishFilter): void {
    this.filter = f;
    this.ctx.events.emit('demolishFilter', f);
    this.applyLayer();
    this.setTarget(null);
  }

  /** Pipes are underground: show the water view while pipes may be picked. */
  private applyLayer(): void {
    this.ctx.showLayer(this.filter === 'pipe' ? 'water' : this.filter === 'powerline' ? 'power' : null);
  }

  deactivate(): void {
    this.setTarget(null);
    this.ctx.showLayer(null);
  }

  private setTarget(t: DemolishTarget | null): void {
    this.target = t;
    if (!t) {
      this.preview.hide();
      this.ctx.world.terrainMaterial.clearHover();
    }
    this.ctx.events.emit('demolishTarget', t);
  }

  private find(ground: Vector3 | null): DemolishTarget | null {
    if (!ground) return null;
    const city = this.ctx.city;
    const f = this.filter;
    const allow = (k: DemolishFilter) => f === 'all' || f === k;
    const powerTarget = (radius: number): DemolishTarget | null => {
      const line = city.powerLines.nearest(ground.x, ground.z, radius);
      return line ? { kind: 'powerline', id: line.id, name: LINE_TYPES.power.name, refund: city.lineRefund('power', line.id) } : null;
    };
    const pipeTarget = (radius: number): DemolishTarget | null => {
      const pipe = city.pipes.nearest(ground.x, ground.z, radius);
      return pipe ? { kind: 'pipe', id: pipe.id, name: LINE_TYPES.pipe.name, refund: city.lineRefund('pipe', pipe.id) } : null;
    };
    if (f === 'tree') {
      const n = city.world.vegetation.countNear(ground.x, ground.z, TREE_RADIUS);
      // A potted tree (decoration) counts too.
      const prop = city.propAt(ground.x, ground.z);
      if (prop && getProp(prop.defId).id.includes('tree')) return { kind: 'prop', id: prop.id, name: getProp(prop.defId).name, refund: city.propRefund(prop.id) };
      return n > 0 ? { kind: 'tree', id: Math.round(ground.x) * 100000 + Math.round(ground.z), name: n === 1 ? tr('Ağaç') : tr`${n} ağaç`, refund: 0 } : null;
    }
    if (f === 'powerline') return powerTarget(8);
    if (f === 'pipe') return pipeTarget(8);
    // A power line hangs above roads and lots: right on the line, the line is the target.
    if (f === 'all') {
      const onLine = powerTarget(2.5);
      if (onLine) return onLine;
      if (this.ctx.pipesVisible()) {
        const onPipe = pipeTarget(2.5);
        if (onPipe) return onPipe;
      }
    }
    if (allow('prop')) {
      const prop = city.propAt(ground.x, ground.z);
      if (prop) return { kind: 'prop', id: prop.id, name: getProp(prop.defId).name, refund: city.propRefund(prop.id) };
      if (f === 'prop') return null;
    }
    const bid = allow('building') ? city.buildingAtWorld(ground.x, ground.z) : 0;
    if (bid) {
      const b = city.buildings.items.get(bid)!;
      return { kind: 'building', id: bid, name: getBuilding(b.defId).name, refund: city.buildingRefund(bid) };
    }
    if (allow('road')) {
      const hit = city.roads.nearestEdge(ground.x, ground.z, f === 'road' ? 4 : 1, true);
      // The city entry road is never a demolish target.
      if (hit && getRoadType(hit.edge.typeId).playerBuildable === false) return null;
      if (hit) return { kind: 'road', id: hit.edge.id, name: getRoadType(hit.edge.typeId).name, refund: city.roadRefund(hit.edge.id) };
    }
    if (f !== 'all') return null;
    return powerTarget(4) ?? (this.ctx.pipesVisible() ? pipeTarget(4) : null);
  }

  private highlight(t: DemolishTarget): void {
    const city = this.ctx.city;
    const mat = this.ctx.world.terrainMaterial;
    if (t.kind === 'powerline' || t.kind === 'pipe') {
      const l = city.linesOf(t.kind === 'powerline' ? 'power' : 'pipe').lines.get(t.id)!;
      mat.clearHover();
      this.preview.showPath([l.a, l.b], 4, 'demolish', this.ctx.world.heightAt);
    } else if (t.kind === 'road') {
      const e = city.roads.edges.get(t.id)!;
      mat.clearHover();
      this.preview.showPath(sampleBezier(city.roads.curveOf(e), 3).points, getRoadType(e.typeId).width + 1, 'demolish', this.ctx.world.heightAt);
    } else if (t.kind === 'tree') {
      const x = Math.floor(t.id / 100000);
      const z = t.id % 100000;
      this.preview.hide();
      mat.setHover(x - TREE_RADIUS, z - TREE_RADIUS, x + TREE_RADIUS, z + TREE_RADIUS, 0xff4d4d);
    } else if (t.kind === 'prop') {
      const p = city.props.get(t.id)!;
      const r = getProp(p.defId).radius;
      this.preview.hide();
      mat.setHover(p.x - r, p.z - r, p.x + r, p.z + r, 0xff4d4d);
    } else {
      const b = city.buildings.items.get(t.id)!;
      this.preview.hide();
      mat.setHover(b.i * CELL_SIZE, b.j * CELL_SIZE, (b.i + b.w) * CELL_SIZE, (b.j + b.d) * CELL_SIZE, 0xff4d4d);
    }
  }

  onPointerMove(_p: PointerInfo, ground: Vector3 | null): void {
    if (this.felling && ground) this.fell(ground);
    const t = this.find(ground);
    if (t?.kind === this.target?.kind && t?.id === this.target?.id) return;
    this.setTarget(t);
    if (t) this.highlight(t);
  }

  onPointerDown(p: PointerInfo, ground?: Vector3 | null): void {
    this.downX = p.x;
    this.downY = p.y;
    if (this.filter === 'tree' && p.button === MouseButton.Left && ground) {
      this.felling = true;
      this.fell(ground);
    }
  }

  /** Cuts the trees under the cursor (tree filter). */
  private fell(ground: Vector3): void {
    const n = this.ctx.city.cutTrees(ground.x, ground.z, TREE_RADIUS);
    if (n > 0) this.ctx.events.emit('sfx', 'demolish');
  }

  onPointerUp(p: PointerInfo, ground: Vector3 | null): void {
    if (this.felling) {
      this.felling = false;
      this.setTarget(null);
      this.onPointerMove(p, ground);
      if (this.filter === 'tree' && (!ground || !this.ctx.city.propAt(ground.x, ground.z))) return;
    }
    if (p.button !== MouseButton.Left || Math.hypot(p.x - this.downX, p.y - this.downY) > 5) return;
    const t = this.find(ground);
    if (t?.kind === 'tree') return;
    if (!t) {
      const hit = ground ? this.ctx.city.roads.nearestEdge(ground.x, ground.z, 4, true) : null;
      if (hit && getRoadType(hit.edge.typeId).playerBuildable === false) {
        this.ctx.events.emit('toast', { kind: 'warning', text: tr('Şehir girişi yıkılamaz: göçmenler, ziyaretçiler ve yük kamyonları bu yoldan gelir.') });
      }
      return;
    }
    const city = this.ctx.city;
    const refund =
      t.kind === 'road'
        ? city.demolishRoad(t.id)
        : t.kind === 'building'
          ? city.demolishBuilding(t.id)
          : t.kind === 'prop'
            ? city.removeProp(t.id)
            : city.demolishLine(t.kind === 'powerline' ? 'power' : 'pipe', t.id);
    this.ctx.events.emit('sfx', 'demolish');
    this.ctx.events.emit('toast', { kind: 'info', text: tr`${t.name} yıkıldı (+₺${refund.toLocaleString(LOCALE)} iade)` });
    this.setTarget(null);
    this.onPointerMove(p, ground);
  }

  onKey(code: string): boolean {
    // Tab cycles the filter.
    if (code === 'Tab') {
      const order: DemolishFilter[] = ['all', 'road', 'building', 'prop', 'tree', 'powerline', 'pipe'];
      this.setFilter(order[(order.indexOf(this.filter) + 1) % order.length]);
      return true;
    }
    return false;
  }

  update(dt: number): void {
    this.preview.tick(dt);
  }
}
