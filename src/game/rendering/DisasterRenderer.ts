import { ConeGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, RingGeometry, SphereGeometry } from 'three';
import { WATER_LEVEL } from '../core/config';
import type { ActiveDisaster, Disasters } from '../systems/Disasters';

const METEOR_FALL = 4;

/**
 * Draws disasters as they play out: a spinning funnel for a tornado, a
 * glowing rock falling from the sky and a dust ring after it hits, a sheet of
 * water rising over a flood plain and draining away.
 */
export class DisasterRenderer {
  readonly group = new Group();
  private readonly views = new Map<number, Group>();
  private readonly funnelMat = new MeshStandardMaterial({ color: 0x5c5f64, transparent: true, opacity: 0.82, roughness: 1, depthWrite: false, side: 2 });
  private readonly rockMat = new MeshStandardMaterial({ color: 0x3a2a20, emissive: 0xff6a1a, emissiveIntensity: 1.6 });
  private readonly dustMat = new MeshBasicMaterial({ color: 0xb59f80, transparent: true, opacity: 0.6, depthWrite: false });
  private readonly waterMat = new MeshStandardMaterial({ color: 0x4a7f9a, transparent: true, opacity: 0.6, roughness: 0.2, depthWrite: false });

  constructor(
    private readonly disasters: Disasters,
    private readonly heightAt: (x: number, z: number) => number,
  ) {
    this.group.name = 'disasters';
  }

  private make(ev: ActiveDisaster): Group {
    const g = new Group();
    if (ev.kind === 'tornado') {
      for (let k = 0; k < 6; k++) {
        const r = 3 + k * 4;
        const m = new Mesh(new ConeGeometry(r, 14, 14, 1, true), this.funnelMat);
        m.position.y = 7 + k * 12;
        m.rotation.x = Math.PI;
        g.add(m);
      }
    } else if (ev.kind === 'meteor') {
      const rock = new Mesh(new SphereGeometry(6, 12, 10), this.rockMat);
      rock.name = 'rock';
      const trail = new Mesh(new CylinderGeometry(1, 6, 70, 10, 1, true), new MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.45, depthWrite: false }));
      trail.name = 'trail';
      const ring = new Mesh(new RingGeometry(1, 4, 40), this.dustMat);
      ring.rotation.x = -Math.PI / 2;
      ring.name = 'ring';
      ring.visible = false;
      g.add(rock, trail, ring);
    } else if (ev.kind === 'flood') {
      const sheet = new Mesh(new CylinderGeometry(ev.radius, ev.radius, 0.2, 48), this.waterMat);
      sheet.name = 'sheet';
      g.add(sheet);
    }
    this.group.add(g);
    return g;
  }

  update(): void {
    const seen = new Set<number>();
    for (const ev of this.disasters.active) {
      seen.add(ev.id);
      let g = this.views.get(ev.id);
      if (!g) this.views.set(ev.id, (g = this.make(ev)));
      if (ev.kind === 'tornado') {
        g.visible = !ev.done;
        g.position.set(ev.px!, this.heightAt(ev.px!, ev.pz!), ev.pz!);
        g.rotation.y = ev.t * 6;
        g.children.forEach((c, k) => (c.position.x = Math.sin(ev.t * 2 + k) * k * 0.8));
      } else if (ev.kind === 'meteor') {
        const ground = this.heightAt(ev.x, ev.z);
        const rock = g.getObjectByName('rock')!;
        const trail = g.getObjectByName('trail')!;
        const ring = g.getObjectByName('ring') as Mesh;
        const f = Math.min(1, ev.t / METEOR_FALL);
        // Comes in at a slant from high up.
        const h = (1 - f) * 900;
        rock.visible = trail.visible = f < 1;
        rock.position.set(ev.x - (1 - f) * 500, ground + h, ev.z - (1 - f) * 300);
        trail.position.set(rock.position.x - 25, rock.position.y + 18, rock.position.z - 15);
        trail.lookAt(ev.x, ground, ev.z);
        trail.rotateX(Math.PI / 2);
        ring.visible = f >= 1;
        if (f >= 1) {
          const u = (ev.t - METEOR_FALL) / 3;
          ring.position.set(ev.x, ground + 1, ev.z);
          ring.scale.setScalar(4 + u * 30);
          (ring.material as MeshBasicMaterial).opacity = Math.max(0, 0.6 * (1 - u));
        }
      } else if (ev.kind === 'flood') {
        const sheet = g.getObjectByName('sheet')!;
        // Rises over 4 s, stays, drains over the last 6 s.
        const rise = Math.min(1, ev.t / 4) * Math.min(1, Math.max(0, (24 - ev.t) / 6));
        sheet.position.set(ev.x, WATER_LEVEL + (ev.level ?? 7) * rise, ev.z);
        sheet.visible = rise > 0.02;
      }
    }
    for (const [id, g] of this.views)
      if (!seen.has(id)) {
        this.group.remove(g);
        this.views.delete(id);
      }
  }

  /** Camera shake while an earthquake is under way (metres of offset, fading out). */
  shake(): number {
    let s = 0;
    for (const ev of this.disasters.active) if (ev.kind === 'earthquake' && ev.t < 4) s = Math.max(s, 2.2 * (1 - ev.t / 4));
    return s;
  }
}
