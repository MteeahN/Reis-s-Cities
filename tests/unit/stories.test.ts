import { describe, expect, it } from 'vitest';
import { GRID_CELLS } from '../../src/game/core/config';
import { careerStyles, careerTitle, STORIES, styleOpensAt } from '../../src/game/data/stories';
import { ARCH_STYLES } from '../../src/game/data/styles';
import { ZoneType } from '../../src/game/data/zones';
import { restoreCity, SAVE_FORMAT, SAVE_VERSION, serializeCity, validateSave } from '../../src/game/save/CitySave';
import { CitySimulation } from '../../src/game/simulation/CitySimulation';
import { City } from '../../src/game/systems/City';
import { StoryRun } from '../../src/game/systems/Story';
import { generateWorld } from '../../src/game/world/generation/generateWorld';
import { World } from '../../src/game/world/World';
import { buildTown } from './helpers/town';

const DAY = 1440;

describe('Stories', () => {
  it('stages pay their grant and lead on; the crossroads waits for a choice; the chosen path wins the story', () => {
    const def = STORIES[1]; // Köyden kasabaya: 150 people, 120 jobs, then a fork
    const run = new StoryRun(def, false, 0);
    const at = (v: Partial<Record<string, number>>) => (m: string) => v[m] ?? 0;
    expect(run.update(at({ population: 100 }), 60)).toBe(0);
    expect(run.update(at({ population: 150 }), 120)).toBe(10000);
    expect(run.step).toBe(1);
    expect(run.state).toBe('playing');
    expect(run.update(at({ jobs: 130 }), 240)).toBe(15000);
    expect(run.state).toBe('fork');
    expect(run.view(240).fork?.options.map((o) => o.label)).toEqual(['Sanayi kasabası', 'Yeşil kasaba']);
    expect(run.update(at({ jobs: 9999 }), 300)).toBe(0); // nothing happens while waiting
    expect(run.choose(1, 360)).toBe(true);
    expect(run.stage()?.goal.metric).toBe('happiness');
    expect(run.update(at({ happiness: 73 }), 400)).toBe(25000);
    expect(run.state).toBe('won');
  });

  it('a stage not reached in time loses the story; hard stories give less time and money; the run is saved', () => {
    const def = STORIES[0];
    const hard = new StoryRun(def, true, 0);
    const first = def.steps[0] as { days: number; reward: number };
    expect(hard.stage()!.days).toBe(Math.max(3, Math.round(first.days * 0.7)));
    expect(hard.stage()!.reward).toBe(first.reward / 2);
    hard.update(() => 0, hard.stage()!.days * DAY);
    expect(hard.state).toBe('lost');
    const back = StoryRun.restore(JSON.parse(JSON.stringify(hard.serialize())));
    expect(back.state).toBe('lost');
    expect(back.hard).toBe(true);
  });
});

describe('Career', () => {
  it('titles rise with population and open styles, the main style first', () => {
    expect(careerTitle(0).name).toBe('Muhtar');
    expect(careerTitle(600).name).toBe('Belde Başkanı');
    expect(careerTitle(12000).name).toBe('Büyükşehir Belediye Başkanı');
    expect(careerStyles('nordic', 0)).toEqual(['nordic']);
    expect(careerStyles('nordic', 1)).toHaveLength(3);
    expect(careerStyles('nordic', 4)).toHaveLength(ARCH_STYLES.length);
    expect(styleOpensAt('nordic', 'nordic')).toBe(0);
    expect(styleOpensAt('nordic', careerStyles('nordic', 1)[1])).toBe(500);
  });

  it('a locked style cannot be zoned; career and story are kept in the save', () => {
    const t = buildTown();
    t.city.career = { mainStyle: 'ottoman', title: 0 };
    t.city.startStory(new StoryRun(STORIES[2], false, 0), false);
    const free: number[] = [];
    for (let k = 0; k < GRID_CELLS * GRID_CELLS && free.length < 4; k++) if (t.city.zones.zoneable[k] > 0 && t.city.occupancy.building[k] === 0) free.push(k);
    // The town already has people, so the first title may have opened a few styles: pick one still locked.
    const open = careerStyles('ottoman', careerTitle(t.city.population.totals().total).index);
    const locked = ARCH_STYLES.find((s) => !open.includes(s))!;
    expect(t.city.styleAllowed(locked)).toBe(false);
    expect(t.city.setZone(free, ZoneType.Commercial, locked)).toBe(0);
    expect(t.city.setZone(free, ZoneType.Commercial, 'ottoman')).toBeGreaterThan(0);
    const data = {
      format: SAVE_FORMAT,
      version: SAVE_VERSION,
      appVersion: 't',
      cityId: 'c',
      name: 'n',
      seed: 12345,
      savedAt: 1,
      clock: { tick: 0, gameMinutes: 0, speed: 1, paused: false },
      camera: null,
      city: serializeCity(t.city, t.sim),
      achievements: { earned: [] },
      history: { samples: [] },
    };
    const valid = validateSave(JSON.parse(JSON.stringify(data))).data;
    const loaded = new City(new World(generateWorld(12345)));
    restoreCity(loaded, new CitySimulation(loaded, 1, { onStats: () => {}, onMilestone: () => {} }), valid.city, 0, 0);
    expect(loaded.career?.mainStyle).toBe('ottoman');
    expect(loaded.story?.def.id).toBe(STORIES[2].id);
  });
});
