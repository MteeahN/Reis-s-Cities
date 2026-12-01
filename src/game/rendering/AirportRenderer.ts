import { BoxGeometry, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { City } from '../systems/City';
import { BuildingRenderer } from './BuildingRenderer';

const CYCLE = 48;

/**
 * A plane taking off from each working airport, over and over: it rolls down
 * the runway, lifts off at its end and climbs away, then the next one comes.
 */
export class AirportRenderer {
  readonly group = new Group();
  private readonly planes = new Map<number, Group>();
  private readonly mat = new MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.5 });
  private readonly tail = new MeshStandardMaterial({ color: 0xd93636, roughness: 0.6 });
  private t = 0;
  private readonly m = new Matrix4();
  private readonly v = new Vector3();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();

  constructor(private readonly city: City) {
    this.group.name = 'planes';
  }

  private plane(): Group {
    const g = new Group();
    const body = new Mesh(new CylinderGeometry(1, 1, 14, 10).rotateZ(Math.PI / 2), this.mat);
    const wings = new Mesh(new BoxGeometry(3, 0.25, 15), this.mat);
    const fin = new Mesh(new BoxGeometry(1.6, 3, 0.3), this.tail);
    fin.position.set(-6.2, 1.6, 0);
    const stab = new Mesh(new BoxGeometry(1.4, 0.2, 5), this.mat);
    stab.position.set(-6.2, 0.4, 0);
    g.add(body, wings, fin, stab);
    for (const c of g.children) c.castShadow = true;
    this.group.add(g);
    return g;
  }

  update(dt: number): void {
    this.t = (this.t + dt) % CYCLE;
    const seen = new Set<number>();
    for (const b of this.city.buildings.items.values()) {
      if (b.defId !== 'airport' || b.state !== 'active') continue;
      seen.add(b.id);
      let g = this.planes.get(b.id);
      if (!g) this.planes.set(b.id, (g = this.plane()));
      // Local path: roll along the runway (x from -27), lift off past its middle, climb away.
      const t = this.t;
      let x: number;
      let y = 1.6;
      let pitch = 0;
      if (t < 14) x = -27 + 0.25 * t * t * 0.55;
      else {
        const u = t - 14;
        x = -27 + 0.25 * 196 * 0.55 + u * 38;
        y = 1.6 + u * u * 0.9;
        pitch = Math.min(0.25, u * 0.06);
      }
      g.visible = x < 900;
      BuildingRenderer.modelMatrix(b, this.m);
      this.v.set(x, y + 0.2, -10.5).applyMatrix4(this.m);
      this.m.decompose(new Vector3(), this.q, this.s);
      g.position.copy(this.v);
      g.quaternion.copy(this.q);
      g.rotateZ(pitch);
    }
    for (const [id, g] of this.planes)
      if (!seen.has(id)) {
        this.group.remove(g);
        this.planes.delete(id);
      }
  }
}
