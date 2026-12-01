import { describe, expect, it } from 'vitest';
import { Approval, APPROVAL_START, DISMISS_DAYS, type ApprovalInput } from '../../src/game/systems/Approval';
import { buildTown } from './helpers/town';

const fine: ApprovalInput = { population: 2000, happiness: 70, unemploymentRate: 0.04, homesWithoutUtilities: 0, homesWithoutGarbage: 0, taxPressure: 0, inDebt: false, congestion: 0.3, sandbox: false };

describe('Mayor approval', () => {
  it('starts at 60 and heads, day by day, for a target made of what voters see', () => {
    const a = new Approval();
    expect(a.value).toBe(APPROVAL_START);
    a.update({ ...fine, unemploymentRate: 0.92, homesWithoutUtilities: 1 }, 1);
    expect(a.target).toBeLessThan(10);
    expect(a.value).toBeLessThan(APPROVAL_START);
    expect(a.value).toBeGreaterThan(a.target); // part of the way, not at once
    expect(a.factors.some((f) => f.label.startsWith('İşsizlik') && f.value < -40)).toBe(true);
    const b = new Approval();
    b.update(fine, 1);
    expect(b.target).toBeGreaterThan(APPROVAL_START);
  });

  it('a small town forgives more: the same troubles weigh less', () => {
    const big = new Approval();
    const small = new Approval();
    big.update({ ...fine, unemploymentRate: 0.5 }, 1);
    small.update({ ...fine, population: 60, unemploymentRate: 0.5 }, 1);
    expect(small.target).toBeGreaterThan(big.target);
  });

  it('a month below 20 % removes the mayor; never in creative mode; recovering resets the count', () => {
    const bad = { ...fine, unemploymentRate: 0.95, homesWithoutUtilities: 1, homesWithoutGarbage: 1, inDebt: true, taxPressure: 6 };
    const a = new Approval();
    let removedOn = -1;
    for (let d = 1; d <= 80 && removedOn < 0; d++) if (a.update(bad, 1)) removedOn = d;
    expect(removedOn).toBeGreaterThan(DISMISS_DAYS);
    expect(a.dismissed).toBe(true);
    const c = new Approval();
    for (let d = 0; d < 120; d++) expect(c.update({ ...bad, sandbox: true }, 1)).toBe(false);
    const r = new Approval();
    for (let d = 0; d < 20; d++) r.update(bad, 1);
    const low = r.lowDays;
    expect(low).toBeGreaterThan(0);
    for (let d = 0; d < 60; d++) r.update(fine, 1);
    expect(r.lowDays).toBe(0);
    expect(r.dismissed).toBe(false);
  });

  it('the simulation keeps it in its save', () => {
    const t = buildTown();
    t.run(600);
    t.sim.approval.value = 33.3;
    t.sim.approval.lowDays = 4;
    const save = JSON.parse(JSON.stringify(t.sim.serialize()));
    expect(save.approval).toEqual({ value: 33.3, lowDays: 4, dismissed: false });
    t.sim.approval.restore(undefined);
    expect(t.sim.approval.value).toBe(APPROVAL_START);
    t.sim.approval.restore(save.approval);
    expect(t.sim.approval.value).toBe(33.3);
    expect(t.sim.stats?.approval).toBeDefined();
  });
});
