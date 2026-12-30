import { BoxGeometry, Group, Mesh, MeshBasicMaterial, type Vector3 } from 'three';
import type { MetroToolState } from '../core/events';
import { MouseButton, type PointerInfo } from '../core/Input';
import { METRO_STATION_ID } from '../simulation/Metro';
import type { Tool, ToolContext } from './Tool';
import { tr } from '../../i18n';

/**
 * Metro lines: click metro stations in the order the trains should run, then
 * press Enter (or "Hattı kur") to dig the tunnels. Escape starts over.
 */
export class MetroTool implements Tool {
  readonly id = 'metro' as const;
  state: MetroToolState = { picked: [], length: 0, cost: 0, error: null };
  private readonly preview = new Group();
  private readonly mat = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false });
  private readonly geo = new BoxGeometry(1, 1, 1);
  private ground: Vector3 | null = null;
  private downX = 0;
  private downY = 0;

  constructor(private readonly ctx: ToolContext) {
    this.preview.renderOrder = 8;
    ctx.overlay.add(this.preview);
  }

  activate(): void {
    this.ctx.setMetroVisible?.(true);
    this.emit();
  }

  deactivate(): void {
    this.ctx.setMetroVisible?.(false);
    this.preview.clear();
  }

  private emit(): void {
    const plan = this.state.picked.length ? this.ctx.city.planMetroLine(this.state.picked) : null;
    this.state = { ...this.state, length: plan?.length ?? 0, cost: plan?.cost ?? 0, error: this.state.picked.length >= 2 ? (plan?.error ?? null) : null };
    this.ctx.events.emit('metroTool', { ...this.state, picked: [...this.state.picked] });
    this.draw();
  }

  /** The picked stations joined up, and on to the cursor. */
  private draw(): void {
    this.preview.clear();
    const pts = this.state.picked.map((id) => this.ctx.city.stationPos(id)).filter((p): p is { x: number; z: number } => !!p);
    if (this.ground && pts.length) pts.push({ x: this.ground.x, z: this.ground.z });
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1];
      const b = pts[k];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.5) continue;
      const m = new Mesh(this.geo, this.mat);
      const mx = (a.x + b.x) / 2;
      const mz = (a.z + b.z) / 2;
      m.position.set(mx, this.ctx.world.heightAt(mx, mz) + 1.2, mz);
      m.scale.set(len, 0.4, 2.2);
      m.rotation.y = Math.atan2(-(b.z - a.z), b.x - a.x);
      m.renderOrder = 8;
      this.preview.add(m);
    }
  }

  /** Builds the line from the picked stations. */
  build(): void {
    const res = this.ctx.city.buildMetroLine(this.state.picked);
    if (res.error) {
      this.ctx.events.emit('toast', { kind: 'error', text: res.error });
      return;
    }
    this.ctx.events.emit('toast', { kind: 'success', text: tr`Metro hattı açıldı (${this.state.picked.length} istasyon)` });
    this.ctx.events.emit('sfx', 'place');
    this.state = { ...this.state, picked: [] };
    this.ctx.onMetroChange?.();
    this.emit();
  }

  clear(): void {
    this.state = { ...this.state, picked: [] };
    this.emit();
  }

  onPointerDown(p: PointerInfo): void {
    this.downX = p.x;
    this.downY = p.y;
  }

  onPointerMove(_p: PointerInfo, ground: Vector3 | null): void {
    this.ground = ground ? ground.clone() : null;
    this.draw();
  }

  onPointerUp(p: PointerInfo, ground: Vector3 | null): void {
    if (p.button !== MouseButton.Left || !ground || Math.hypot(p.x - this.downX, p.y - this.downY) > 5) return;
    const id = this.ctx.city.buildingAtWorld(ground.x, ground.z);
    const b = id ? this.ctx.city.buildings.items.get(id) : undefined;
    if (!b || b.defId !== METRO_STATION_ID) {
      this.ctx.events.emit('toast', { kind: 'warning', text: tr('Bir metro istasyonuna tıklayın (Hizmetler → Ulaşım)') });
      return;
    }
    if (b.state !== 'active') {
      this.ctx.events.emit('toast', { kind: 'warning', text: tr('Bu istasyon henüz çalışmıyor') });
      return;
    }
    if (this.state.picked[this.state.picked.length - 1] === b.id) return;
    this.state = { ...this.state, picked: [...this.state.picked, b.id] };
    this.emit();
  }

  onKey(code: string): boolean {
    if (code === 'Enter' && this.state.picked.length >= 2) {
      this.build();
      return true;
    }
    if (code === 'Escape' && this.state.picked.length) {
      this.clear();
      return true;
    }
    if (code === 'Backspace' && this.state.picked.length) {
      this.state = { ...this.state, picked: this.state.picked.slice(0, -1) };
      this.emit();
      return true;
    }
    return false;
  }

  update(): void {}
}
