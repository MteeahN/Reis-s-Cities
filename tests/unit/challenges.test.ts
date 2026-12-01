import { describe, expect, it } from 'vitest';
import { GRID_CELLS } from '../../src/game/core/config';
import { CHALLENGES, dailyChallenge, starsFor } from '../../src/game/data/challenges';
import { ZoneType } from '../../src/game/data/zones';
import { restoreCity, SAVE_FORMAT, SAVE_VERSION, serializeCity, validateSave } from '../../src/game/save/CitySave';
import { CitySimulation } from '../../src/game/simulation/CitySimulation';
import { ChallengeRun } from '../../src/game/systems/Challenge';
import { City } from '../../src/game/systems/City';
import { generateWorld } from '../../src/game/world/generation/generateWorld';
import { World } from '../../src/game/world/World';
import { buildTown } from './helpers/town';

describe('Challenges', () => {
  it('the daily challenge is the same for everyone on a day and changes the next day', () => {
    expect(dailyChallenge('2026-12-01')).toEqual(dailyChallenge('2026-12-01'));
    const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'].map((d) => JSON.stringify({ ...dailyChallenge(d), id: '', name: '' }));
    expect(new Set(days).size).toBeGreaterThan(1);
    expect(dailyChallenge('2026-12-01').id).toBe('daily-2026-12-01');
  });

  it('stars are the highest tier reached; it ends with three stars or when time runs out', () => {
    const def = CHALLENGES[0];
    expect(starsFor(def.goal, def.goal.tiers[1])).toBe(2);
    const run = new ChallengeRun(def, 0);
    expect(run.update(def.goal.tiers[0], 60)).toBe(false);
    expect(run.update(0, 120)).toBe(false);
    expect(run.best).toBe(1); // a drop does not take a star back
    expect(run.daysLeft(1440)).toBe(def.days - 1);
    expect(run.update(0, def.days * 1440)).toBe(true);
    expect(run.finished).toBe(true);
    const fast = new ChallengeRun(def, 0);
    expect(fast.update(def.goal.tiers[2], 60)).toBe(true);
    expect(fast.best).toBe(3);
  });

  it('rules take effect: starting money, no loans, banned zones; the run is saved with the city', () => {
    const t = buildTown();
    const def = { ...CHALLENGES[0], rules: { budget: 18000, noLoans: true, banZones: [ZoneType.Industrial] } };
    t.city.startChallenge(new ChallengeRun(def, 0), true);
    expect(t.city.treasury.balance).toBe(18000);
    expect(t.city.economy.takeLoan('small')).toBeNull();
    const free: number[] = [];
    for (let k = 0; k < GRID_CELLS * GRID_CELLS && free.length < 4; k++) if (t.city.zones.zoneable[k] > 0) free.push(k);
    expect(t.city.setZone(free, ZoneType.Industrial)).toBe(0);
    expect(t.city.setZone(free, ZoneType.Commercial)).toBeGreaterThan(0);
    t.city.challenge!.update(def.goal.tiers[0], 600);
    const data = {
      format: SAVE_FORMAT,
      version: SAVE_VERSION,
      appVersion: 't',
      cityId: 'c',
      name: 'n',
      seed: 12345,
      savedAt: 1,
      clock: { tick: 0, gameMinutes: 600, speed: 1, paused: false },
      camera: null,
      city: serializeCity(t.city, t.sim),
      achievements: { earned: [] },
      history: { samples: [] },
    };
    const valid = validateSave(JSON.parse(JSON.stringify(data))).data;
    const loaded = new City(new World(generateWorld(12345)));
    restoreCity(loaded, new CitySimulation(loaded, 1, { onStats: () => {}, onMilestone: () => {} }), valid.city, 0, 600);
    expect(loaded.challenge?.def.id).toBe(def.id);
    expect(loaded.challenge?.best).toBe(1);
    expect(loaded.economy.takeLoan('small')).toBeNull();
    expect(loaded.bannedZones.has(ZoneType.Industrial)).toBe(true);
  });
});
