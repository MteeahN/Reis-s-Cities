import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import type { City } from '../systems/City';

/**
 * Draws the metro lines (tunnels between stations) as coloured bands just
 * above the ground: shown while the metro tool or the transit view is on.
 */
export class MetroRenderer {
  readonly group = new Group();
  private seen = -1;
  private stationsSeen = '';
  private readonly geo = new BoxGeometry(1, 1, 1);
  private readonly mats = new Map<string, MeshBasicMaterial>();

  constructor(private readonly city: City) {
    this.group.name = 'metro';
    this.group.visible = false;
  }

  setVisible(v: boolean): void {
    this.group.visible = v;
  }

  private mat(color: string): MeshBasicMaterial {
    let m = this.mats.get(color);
    if (!m) this.mats.set(color, (m = new MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false })));
    return m;
  }

  update(): void {
    if (!this.group.visible) return;
    const metro = this.city.metro;
    // Rebuild when lines change or a station appears / goes.
    const key = [...metro.lines.values()].map((l) => l.stations.map((s) => (this.city.stationPos(s) ? 1 : 0)).join('')).join('|');
    if (metro.version === this.seen && key === this.stationsSeen) return;
    this.seen = metro.version;
    this.stationsSeen = key;
    this.group.clear();
    let lane = 0;
    for (const l of metro.lines.values()) {
      const pts = l.stations.map((s) => this.city.stationPos(s)).filter((p): p is { x: number; z: number } => !!p);
      const off = (lane++ % 3) * 1.2;
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1];
        const b = pts[k];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 0.5) continue;
        const mx = (a.x + b.x) / 2;
        const mz = (a.z + b.z) / 2;
        const m = new Mesh(this.geo, this.mat(l.color));
        m.position.set(mx, this.city.world.heightAt(mx, mz) + 0.8 + off, mz);
        m.scale.set(len, 0.35, 1.8);
        m.rotation.y = Math.atan2(-(b.z - a.z), b.x - a.x);
        m.renderOrder = 6;
        this.group.add(m);
      }
    }
  }
}
