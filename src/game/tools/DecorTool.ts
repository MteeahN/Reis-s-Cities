import { BoxGeometry, Mesh, MeshBasicMaterial, type BufferGeometry, type Vector3 } from 'three';
import type { DecorToolState } from '../core/events';
import { MouseButton, type PointerInfo } from '../core/Input';
import { getProp, PROPS } from '../data/decor';
import { partsGeometry } from '../entities/building/BuildingModels';
import { rowSpots, scatterSpots, withMirror, type Spot } from './placement/propLayout';
import type { Tool, ToolContext } from './Tool';
import { LOCALE, tr } from '../../i18n';

/** Rotation step (degrees) for R. */
const ROT_STEP = 45;
/** Most decorations one stroke lays (and the preview shows). */
const MAX_GHOSTS = 80;

/**
 * Decorations, purely cosmetic:
 * - one at a time: a translucent preview follows the cursor (green: fits,
 *   red: not here); click to place, R to rotate;
 * - in a row: drag from start to end; they are laid every `spacing` metres,
 *   turned along the row;
 * - scattered: drag out a circle; they are spread inside it at random turns.
 * With a mirror line, every piece also gets its mirror image across it (the
 * first click after turning the mirror on puts the line there). A stroke is
 * one undoable action; the bulldozer gives half the price back.
 */
export class DecorTool implements Tool {
  readonly id = 'decor' as const;
  state: DecorToolState = { defId: PROPS[0].id, rot: 0, error: null, mode: 'single', spacing: 0, density: 4, mirror: 'none', mirrorAt: null };
  private readonly okMat = new MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.55, depthWrite: false });
  private readonly badMat = new MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.55, depthWrite: false });
  private geo: BufferGeometry;
  private readonly ghosts: Mesh[] = [];
  private readonly axisLine: Mesh;
  private ground: Vector3 | null = null;
  private anchor: { x: number; z: number } | null = null;
  private downX = 0;
  private downY = 0;
  private seed = 1;

  constructor(private readonly ctx: ToolContext) {
    this.geo = partsGeometry(getProp(this.state.defId).parts);
    this.axisLine = new Mesh(new BoxGeometry(1, 0.15, 1), new MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.8, depthWrite: false }));
    this.axisLine.visible = false;
    this.axisLine.renderOrder = 7;
    ctx.overlay.add(this.axisLine);
  }

  setState(patch: Partial<DecorToolState>): void {
    const prev = this.state;
    this.state = { ...this.state, ...patch };
    if (this.state.defId !== prev.defId) {
      this.geo.dispose();
      this.geo = partsGeometry(getProp(this.state.defId).parts);
      for (const g of this.ghosts) g.geometry = this.geo;
    }
    // Turning the mirror on (or to the other axis) waits for a click to set the line.
    if (patch.mirror !== undefined && patch.mirror !== prev.mirror) this.state.mirrorAt = null;
    this.refresh();
  }

  activate(): void {
    this.refresh();
  }

  deactivate(): void {
    this.anchor = null;
    for (const g of this.ghosts) g.visible = false;
    this.axisLine.visible = false;
  }

  /** Spacing in a row: the piece's own width plus a little, unless set. */
  private spacing(): number {
    return this.state.spacing > 0 ? this.state.spacing : getProp(this.state.defId).radius * 2 + 0.3;
  }

  /** Where the current stroke (or the cursor) would lay pieces. */
  private spots(): Spot[] {
    const g = this.ground;
    if (!g) return [];
    const turn = (this.state.rot * Math.PI) / 180;
    let base: Spot[];
    if (this.anchor && this.state.mode === 'row') base = rowSpots(this.anchor, g, this.spacing(), turn, MAX_GHOSTS);
    else if (this.anchor && this.state.mode === 'scatter') {
      const r = Math.max(2, Math.hypot(g.x - this.anchor.x, g.z - this.anchor.z));
      base = scatterSpots(this.anchor, r, getProp(this.state.defId).radius * 2, this.state.density, this.seed, MAX_GHOSTS);
    } else base = [{ x: g.x, z: g.z, rot: turn }];
    return withMirror(base, this.state.mirror, this.state.mirrorAt).slice(0, MAX_GHOSTS);
  }

  private ghost(n: number): Mesh {
    while (this.ghosts.length <= n) {
      const m = new Mesh(this.geo, this.okMat);
      m.renderOrder = 7;
      m.visible = false;
      this.ctx.overlay.add(m);
      this.ghosts.push(m);
    }
    return this.ghosts[n];
  }

  private refresh(): void {
    const awaitingLine = this.state.mirror !== 'none' && this.state.mirrorAt === null;
    const spots = awaitingLine ? [] : this.spots();
    let error: string | null = null;
    spots.forEach((s, n) => {
      const e = this.ctx.city.propError(this.state.defId, s.x, s.z);
      if (n === 0) error = e;
      const m = this.ghost(n);
      m.visible = true;
      m.material = e ? this.badMat : this.okMat;
      m.position.set(s.x, this.ctx.world.heightAt(s.x, s.z) + 0.02, s.z);
      m.rotation.y = s.rot;
    });
    for (let n = spots.length; n < this.ghosts.length; n++) this.ghosts[n].visible = false;
    this.drawAxis();
    this.state = { ...this.state, error: awaitingLine ? tr('Ayna çizgisini koymak için tıklayın') : error };
    this.ctx.events.emit('decorTool', { ...this.state });
  }

  private drawAxis(): void {
    const g = this.ground;
    const s = this.state;
    if (s.mirror === 'none' || !g) {
      this.axisLine.visible = false;
      return;
    }
    const at = s.mirrorAt ?? (s.mirror === 'x' ? g.z : g.x);
    const x = s.mirror === 'x' ? g.x : at;
    const z = s.mirror === 'x' ? at : g.z;
    this.axisLine.visible = true;
    this.axisLine.position.set(x, this.ctx.world.heightAt(x, z) + 0.3, z);
    this.axisLine.scale.set(s.mirror === 'x' ? 120 : 0.3, 1, s.mirror === 'x' ? 0.3 : 120);
  }

  onPointerDown(p: PointerInfo, ground: Vector3 | null): void {
    this.downX = p.x;
    this.downY = p.y;
    if (p.button !== MouseButton.Left || !ground) return;
    if (this.state.mirror !== 'none' && this.state.mirrorAt === null) return;
    if (this.state.mode !== 'single') {
      this.anchor = { x: ground.x, z: ground.z };
      this.seed = (Math.floor(ground.x * 131) ^ Math.floor(ground.z * 977)) >>> 0;
    }
  }

  onPointerMove(_p: PointerInfo, ground: Vector3 | null): void {
    this.ground = ground ? ground.clone() : null;
    this.refresh();
  }

  onPointerUp(p: PointerInfo, ground: Vector3 | null): void {
    if (p.button !== MouseButton.Left || !ground) return;
    this.ground = ground.clone();
    // Shift+click, or the first click with the mirror on: put the mirror line here.
    if (this.state.mirror !== 'none' && (this.state.mirrorAt === null || p.shift)) {
      this.state = { ...this.state, mirrorAt: this.state.mirror === 'x' ? ground.z : ground.x };
      this.ctx.events.emit('toast', { kind: 'info', text: tr('Ayna çizgisi kondu (Shift+tık ile taşıyın)') });
      this.refresh();
      return;
    }
    const dragged = Math.hypot(p.x - this.downX, p.y - this.downY) > 5;
    if (this.state.mode === 'single' && dragged) return;
    const spots = this.spots();
    this.anchor = null;
    const def = getProp(this.state.defId);
    const res = this.ctx.city.placeProps(def.id, spots);
    if (res.placed > 0) this.ctx.events.emit('sfx', 'place');
    if (res.placed === 0) this.ctx.events.emit('toast', { kind: 'error', text: res.error ?? tr('Buraya konamaz') });
    else if (res.skipped > 0) this.ctx.events.emit('toast', { kind: 'info', text: tr`${res.placed} ${def.name.toLocaleLowerCase(LOCALE)} kondu, ${res.skipped} yer uygun değildi` });
    this.refresh();
  }

  onKey(code: string): boolean {
    if (code === 'KeyR') {
      this.setState({ rot: (this.state.rot + ROT_STEP) % 360 });
      return true;
    }
    if (code === 'Escape' && this.anchor) {
      this.anchor = null;
      this.refresh();
      return true;
    }
    return false;
  }

  update(): void {}
}
