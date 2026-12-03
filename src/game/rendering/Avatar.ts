import { BoxGeometry, CapsuleGeometry, CylinderGeometry, type BufferGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry } from 'three';
import { inkEdges, patchInk } from './ink';

/** One material with the drawn ink outline. */
function mat(color: number, roughness = 0.8): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color, roughness, metalness: 0 });
  patchInk(m, { fade: [40, 160], width: 1, strength: 0.8 });
  return m;
}

/** A mesh from a geometry (with ink edges), casting a shadow. */
function part(geo: BufferGeometry, material: MeshStandardMaterial, x = 0, y = 0, z = 0): Mesh {
  const m = new Mesh(inkEdges(geo, 35), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

/**
 * The player's character in walk mode: a jointed figure (hips, waist, chest,
 * neck and head; upper arms, forearms, hands; thighs, shins, shoes): the
 * mayor in a dark suit and red tie, with the sash of office and a gold badge. `animate` bends knees and
 * elbows as it walks, bobs and turns the body a little, and breathes when it
 * stands still.
 */
export class Avatar {
  readonly group = new Group();
  private readonly hips = new Group();
  private readonly chest = new Group();
  private readonly head = new Group();
  private readonly legs: { thigh: Group; shin: Group }[] = [];
  private readonly arms: { upper: Group; fore: Group }[] = [];
  private readonly materials: MeshStandardMaterial[] = [];
  private t = 0;

  constructor() {
    // The mayor: a dark suit, white shirt and red tie, polished shoes, greying hair and the
    // red-and-white sash of office across the chest.
    const jacket = mat(0x1f2a44, 0.6);
    const jacketDark = mat(0x161e31, 0.6);
    const shirt = mat(0xf6f4ee);
    const jeans = mat(0x1f2a44, 0.65);
    const skin = mat(0xe3b48c, 0.65);
    const hair = mat(0x8c8780, 0.9);
    const shoe = mat(0x17181b, 0.3);
    const sole = mat(0x0e0f11, 0.9);
    const bag = mat(0xc8252b, 0.6);
    const sashWhite = mat(0xf6f4ee, 0.6);
    const tie = mat(0xb3202a, 0.5);
    const gold = mat(0xd4af37, 0.35);
    const eye = mat(0x1d1f24, 0.4);
    this.materials.push(jacket, jacketDark, shirt, jeans, skin, hair, shoe, sole, bag, sashWhite, tie, gold, eye);

    // Hips at 0.95 m: the legs hang from them, the waist and chest stand on them.
    this.hips.position.y = 0.95;
    this.group.add(this.hips);
    this.hips.add(part(new BoxGeometry(0.36, 0.2, 0.22), jeans, 0, 0.02, 0));
    this.hips.add(part(new BoxGeometry(0.37, 0.05, 0.23), sole, 0, 0.12, 0));
    for (const side of [-1, 1]) {
      const thigh = new Group();
      thigh.position.set(side * 0.1, -0.02, 0);
      thigh.add(part(new CapsuleGeometry(0.085, 0.3, 6, 14), jeans, 0, -0.22, 0));
      const shin = new Group();
      shin.position.y = -0.44;
      shin.add(part(new CapsuleGeometry(0.07, 0.3, 6, 14), jeans, 0, -0.2, 0));
      // Oxford shoes: a rounded toe, toe forwards (+z).
      shin.add(part(new BoxGeometry(0.12, 0.08, 0.24), shoe, 0, -0.44, 0.03));
      shin.add(part(new SphereGeometry(0.06, 8, 6).scale(1, 0.7, 1.1), shoe, 0, -0.45, 0.15));
      shin.add(part(new BoxGeometry(0.135, 0.03, 0.28), sole, 0, -0.495, 0.05));
      thigh.add(shin);
      this.hips.add(thigh);
      this.legs.push({ thigh, shin });
    }

    // Chest: a jacket over a shirt, open at the front, with a collar.
    this.chest.position.y = 0.12;
    this.hips.add(this.chest);
    this.chest.add(part(new CylinderGeometry(0.21, 0.18, 0.56, 14).scale(1, 1, 0.62), jacket, 0, 0.3, 0));
    // Shirt and tie in the V of the jacket, lapels, buttons, a pocket square.
    this.chest.add(part(new BoxGeometry(0.11, 0.3, 0.03), shirt, 0, 0.42, 0.115));
    this.chest.add(part(new BoxGeometry(0.045, 0.28, 0.02).translate(0, -0.14, 0), tie, 0, 0.56, 0.13));
    this.chest.add(part(new BoxGeometry(0.06, 0.04, 0.025), tie, 0, 0.56, 0.13));
    for (const sd of [-1, 1]) this.chest.add(part(new BoxGeometry(0.05, 0.28, 0.02).rotateZ(sd * 0.3), jacketDark, sd * 0.07, 0.44, 0.125));
    this.chest.add(part(new BoxGeometry(0.3, 0.06, 0.2), jacketDark, 0, 0.6, 0));
    for (const y of [0.12, 0.24]) this.chest.add(part(new SphereGeometry(0.014, 6, 4), jacketDark, 0.02, y, 0.13));
    this.chest.add(part(new BoxGeometry(0.06, 0.03, 0.02), sashWhite, -0.12, 0.47, 0.12));
    // The sash: red with white edges, from the right shoulder to the left hip, and a gold badge.
    this.chest.add(part(new BoxGeometry(0.09, 0.68, 0.02).rotateZ(-0.6), bag, 0.01, 0.3, 0.135));
    this.chest.add(part(new BoxGeometry(0.09, 0.68, 0.02).rotateZ(-0.6), bag, 0.01, 0.3, -0.135));
    this.chest.add(part(new BoxGeometry(0.012, 0.68, 0.022).rotateZ(-0.6), sashWhite, -0.03, 0.27, 0.137));
    this.chest.add(part(new BoxGeometry(0.012, 0.68, 0.022).rotateZ(-0.6), sashWhite, 0.05, 0.33, 0.137));
    this.chest.add(part(new CylinderGeometry(0.035, 0.035, 0.015, 10).rotateX(Math.PI / 2), gold, 0.13, 0.5, 0.13));

    for (const side of [-1, 1]) {
      const upper = new Group();
      upper.position.set(side * 0.25, 0.55, 0);
      upper.add(part(new SphereGeometry(0.085, 8, 6), jacket));
      upper.add(part(new CapsuleGeometry(0.065, 0.22, 6, 14), jacket, 0, -0.16, 0));
      const fore = new Group();
      fore.position.y = -0.32;
      fore.add(part(new CapsuleGeometry(0.055, 0.2, 6, 14), jacket, 0, -0.13, 0));
      fore.add(part(new BoxGeometry(0.075, 0.03, 0.08), shirt, 0, -0.25, 0));
      if (side < 0) fore.add(part(new CylinderGeometry(0.04, 0.04, 0.012, 10).rotateZ(Math.PI / 2), gold, -0.045, -0.24, 0));
      fore.add(part(new SphereGeometry(0.055, 8, 6).scale(0.8, 1.1, 1), skin, 0, -0.31, 0.01));
      upper.add(fore);
      this.chest.add(upper);
      this.arms.push({ upper, fore });
    }

    // Neck and head: face, nose, ears, eyes and short hair with a fringe.
    this.head.position.y = 0.62;
    this.chest.add(this.head);
    this.head.add(part(new CylinderGeometry(0.055, 0.06, 0.1, 8), skin, 0, 0.04, 0));
    this.head.add(part(new SphereGeometry(0.125, 14, 10).scale(0.92, 1.08, 1), skin, 0, 0.2, 0));
    this.head.add(part(new BoxGeometry(0.035, 0.055, 0.05), skin, 0, 0.18, 0.125));
    for (const side of [-1, 1]) {
      this.head.add(part(new SphereGeometry(0.03, 6, 4).scale(0.5, 1, 0.8), skin, side * 0.118, 0.19, 0));
      this.head.add(part(new SphereGeometry(0.014, 6, 4), eye, side * 0.04, 0.22, 0.11));
    }
    this.head.add(part(new SphereGeometry(0.133, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.96, 0.9, 1.02), hair, 0, 0.225, -0.008));
    // Neat side parting, a little thinner on top; a moustache.
    this.head.add(part(new BoxGeometry(0.2, 0.035, 0.05).rotateX(-0.2), hair, 0.01, 0.295, 0.095));
    this.head.add(part(new BoxGeometry(0.06, 0.016, 0.02), hair, 0, 0.145, 0.122));
  }

  /**
   * Poses the figure: `walked` is the distance walked (m), `moving` whether
   * it walks now, `dt` real seconds (for breathing).
   */
  animate(walked: number, moving: boolean, dt: number): void {
    this.t += dt;
    const ph = walked * 2.2;
    const s = moving ? Math.sin(ph) : 0;
    const c = moving ? Math.cos(ph) : 0;
    this.legs.forEach(({ thigh, shin }, k) => {
      const dir = k === 0 ? 1 : -1;
      const swing = s * dir;
      thigh.rotation.x = swing * 0.55;
      // The knee bends while the leg swings forward (lifting the foot), straight when planted.
      shin.rotation.x = moving ? Math.max(0, -Math.sin(ph * dir + 0.9)) * 0.9 : 0;
    });
    this.arms.forEach(({ upper, fore }, k) => {
      const dir = k === 0 ? -1 : 1;
      upper.rotation.x = s * dir * 0.5;
      upper.rotation.z = (k === 0 ? 1 : -1) * 0.06;
      fore.rotation.x = -0.25 - (moving ? Math.max(0, s * dir) * 0.35 : 0);
    });
    // Bob twice a stride, twist the chest against the hips, breathe when standing.
    const breathe = Math.sin(this.t * 1.8) * 0.006;
    this.hips.position.y = 0.95 + (moving ? Math.abs(c) * 0.035 - 0.02 : 0);
    this.hips.rotation.y = s * 0.08;
    this.chest.rotation.y = -s * 0.14;
    this.chest.position.y = 0.12 + breathe;
    this.chest.rotation.x = moving ? 0.06 : 0;
    this.head.rotation.y = s * 0.06;
  }

  dispose(): void {
    this.group.traverse((o) => {
      if ((o as Mesh).isMesh) (o as Mesh).geometry.dispose();
    });
    this.materials.forEach((m) => m.dispose());
  }
}
