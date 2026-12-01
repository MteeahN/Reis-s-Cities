import { describe, expect, it } from 'vitest';
import { ZoneType } from '../../src/game/data/zones';
import { residentQuote } from '../../src/game/systems/ResidentVoice';
import { buildTown } from './helpers/town';

describe('Building panel extras', () => {
  it('a heritage site does not level up and survives rezoning around it; the status is saved with the building', () => {
    const t = buildTown();
    t.run(1500);
    const home = [...t.city.buildings.items.values()].find((b) => b.zone === ZoneType.Residential && b.state === 'active')!;
    t.city.buildings.replace(home.id, { heritage: true });
    expect(t.sim.levelBlockers(home)[0]).toMatch(/Sit alanı/);
    expect(t.sim.canUpgrade(home)).toBe(false);
    t.city.setZone([...home.cells], ZoneType.Commercial);
    expect(t.city.buildings.items.has(home.id)).toBe(true);
    // Without it, rezoning clears the home as before.
    const other = [...t.city.buildings.items.values()].find((b) => b.zone === ZoneType.Residential && b.id !== home.id)!;
    t.city.setZone([...other.cells], ZoneType.Commercial);
    expect(t.city.buildings.items.has(other.id)).toBe(false);
  });

  it('residents speak of their first trouble, or say something content; the line is stable', () => {
    const t = buildTown();
    t.run(1500);
    const home = [...t.city.buildings.items.values()].find((b) => b.zone === ZoneType.Residential && b.state === 'active' && b.occupants > 0)!;
    const a = residentQuote(home, true, t.city, { unmet: 0, illegal: 0 });
    expect(typeof a).toBe('string');
    expect(residentQuote(home, true, t.city, { unmet: 0, illegal: 0 })).toBe(a);
    const parking = residentQuote(home, true, t.city, { unmet: 3, illegal: 0 });
    if (t.city.utilities.power.has(home.id) && t.city.utilities.water.has(home.id)) expect(parking).toMatch(/park|Kaldırım/);
    home.heritage = true;
    expect(residentQuote(home, true, t.city, null)).toMatch(/sit alanı|korunuyor/i);
  });
});
