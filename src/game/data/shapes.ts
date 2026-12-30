import { tr } from '../../i18n';

/**
 * Hand-shaped growables: a template with its storeys, look, lot size or wings
 * changed by the player. The shape is written into the building's model id
 * (`res2_apt_s@f5.v2.s2x1.wL`), so every system that reads a building's
 * capacity, power, water or model from its id sees the shaped one, and saves
 * keep it with no extra field.
 */
export type Wings = 'L' | 'T' | 'U';

export interface BuildingShape {
  /** Storeys of the spec (the template's own when absent). */
  floors?: number;
  /** Look variant 0–5 (colours, roof, details). */
  variant?: number;
  /** Lot in cells at rotation 0: along the road, away from it. */
  size?: [number, number];
  wings?: Wings;
}

export const WINGS: readonly Wings[] = ['L', 'T', 'U'];
export const WING_LABEL: Record<Wings, string> = { L: tr('L biçimli'), T: tr('T biçimli'), U: tr('U biçimli') };
/** Largest lot side a shaped building may have (cells). */
export const MAX_LOT = 3;

/** Model id of a template with a shape (the template's own id when nothing is set). */
export function shapedId(base: string, s: BuildingShape): string {
  const parts: string[] = [];
  if (s.floors !== undefined) parts.push(`f${s.floors}`);
  if (s.variant !== undefined) parts.push(`v${s.variant}`);
  if (s.size) parts.push(`s${s.size[0]}x${s.size[1]}`);
  if (s.wings) parts.push(`w${s.wings}`);
  return parts.length ? `${base}@${parts.join('.')}` : base;
}

/** The template and shape of a shaped model id; the id itself and no shape otherwise. */
export function parseShaped(id: string): { base: string; shape: BuildingShape } {
  const at = id.indexOf('@');
  if (at < 0) return { base: id, shape: {} };
  const shape: BuildingShape = {};
  for (const p of id.slice(at + 1).split('.')) {
    const m = /^([fvsw])(.+)$/.exec(p);
    if (!m) continue;
    if (m[1] === 'f') shape.floors = Number(m[2]);
    else if (m[1] === 'v') shape.variant = Number(m[2]);
    else if (m[1] === 's') {
      const [a, b] = m[2].split('x').map(Number);
      shape.size = [a, b];
    } else if (m[1] === 'w' && (WINGS as readonly string[]).includes(m[2])) shape.wings = m[2] as Wings;
  }
  return { base: id.slice(0, at), shape };
}

/** True when the building's mass was changed by hand (storeys, lot or wings; a look alone does not count). */
export function isReshaped(id: string): boolean {
  const s = parseShaped(id).shape;
  return s.floors !== undefined || !!s.size || !!s.wings;
}
