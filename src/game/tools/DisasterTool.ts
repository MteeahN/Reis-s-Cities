import type { Vector3 } from 'three';
import type { DisasterToolState } from '../core/events';
import { MouseButton, type PointerInfo } from '../core/Input';
import { DISASTERS } from '../systems/Disasters';
import type { Tool, ToolContext } from './Tool';

/** Disasters: pick one, click where it strikes. It can't be undone. */
export class DisasterTool implements Tool {
  readonly id = 'disaster' as const;
  state: DisasterToolState = { kind: 'fire' };
  private downX = 0;
  private downY = 0;

  constructor(private readonly ctx: ToolContext) {}

  setState(patch: Partial<DisasterToolState>): void {
    this.state = { ...this.state, ...patch };
    this.ctx.events.emit('disasterTool', { ...this.state });
  }

  activate(): void {
    this.ctx.events.emit('disasterTool', { ...this.state });
  }

  deactivate(): void {
    this.ctx.world.terrainMaterial.clearHover();
  }

  onPointerDown(p: PointerInfo): void {
    this.downX = p.x;
    this.downY = p.y;
  }

  onPointerMove(_p: PointerInfo, ground: Vector3 | null): void {
    if (!ground) return this.ctx.world.terrainMaterial.clearHover();
    const r = this.state.kind === 'earthquake' ? 60 : this.state.kind === 'flood' ? 60 : 20;
    this.ctx.world.terrainMaterial.setHover(ground.x - r, ground.z - r, ground.x + r, ground.z + r, 0xff4d4d);
  }

  onPointerUp(p: PointerInfo, ground: Vector3 | null): void {
    if (p.button !== MouseButton.Left || !ground || Math.hypot(p.x - this.downX, p.y - this.downY) > 5) return;
    this.ctx.triggerDisaster?.(this.state.kind, ground.x, ground.z);
  }

  onKey(): boolean {
    return false;
  }

  update(): void {}

  static names = DISASTERS;
}
