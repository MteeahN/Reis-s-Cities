import { HARD, isFork, type StoryDef, type StoryStage } from '../data/stories';
import { retranslateAll } from '../../i18n';

const DAY = 1440;

export interface StorySave {
  def: StoryDef;
  hard: boolean;
  step: number;
  /** Path picked at each fork (by step index). */
  choices: Record<number, number>;
  stageStart: number;
  value: number;
  state: 'playing' | 'fork' | 'won' | 'lost';
}

export interface StoryView {
  def: StoryDef;
  hard: boolean;
  /** Stage number (1-based) and how many stages the story has. */
  stage: number;
  stages: number;
  current: StoryStage | null;
  value: number;
  daysLeft: number;
  state: StorySave['state'];
  /** The crossroads waiting for a choice. */
  fork: { prompt: string; options: { label: string; title: string; text: string; target: number; metric: string; days: number; reward: number }[] } | null;
}

/**
 * A story being played: stages with a goal each, measured from the city every
 * game hour. Reaching a goal in time pays its grant and opens the next stage;
 * at a crossroads the game waits for the player's choice; running out of time
 * loses the story.
 */
export class StoryRun {
  step = 0;
  choices: Record<number, number> = {};
  value = 0;
  state: StorySave['state'] = 'playing';

  constructor(
    readonly def: StoryDef,
    readonly hard: boolean,
    public stageStart: number,
  ) {}

  /** The stage being played (a fork resolves to the chosen path). */
  stage(): StoryStage | null {
    const s = this.def.steps[this.step];
    if (!s) return null;
    if (!isFork(s)) return this.scaled(s);
    const c = this.choices[this.step];
    return c === undefined ? null : this.scaled(s.options[c]);
  }

  private scaled(s: StoryStage): StoryStage {
    return this.hard ? { ...s, days: Math.max(3, Math.round(s.days * HARD.days)), reward: Math.round(s.reward * HARD.reward) } : s;
  }

  /**
   * Measures the current goal. Returns the grant to pay when a stage was just
   * completed (0 otherwise); the state tells whether the story moved on, waits
   * at a fork, was won or lost.
   */
  update(value: (metric: StoryStage['goal']['metric']) => number, minute: number): number {
    if (this.state !== 'playing') return 0;
    const s = this.stage();
    if (!s) return 0;
    this.value = Math.round(value(s.goal.metric));
    if (this.value >= s.goal.target) {
      this.step++;
      this.stageStart = minute;
      this.value = 0;
      const next = this.def.steps[this.step];
      this.state = !next ? 'won' : isFork(next) ? 'fork' : 'playing';
      return s.reward;
    }
    if (minute - this.stageStart >= s.days * DAY) this.state = 'lost';
    return 0;
  }

  /** Takes a path at the crossroads. */
  choose(option: number, minute: number): boolean {
    const s = this.def.steps[this.step];
    if (this.state !== 'fork' || !s || !isFork(s) || !s.options[option]) return false;
    this.choices[this.step] = option;
    this.stageStart = minute;
    this.value = 0;
    this.state = 'playing';
    return true;
  }

  view(minute: number): StoryView {
    const s = this.stage();
    const raw = this.def.steps[this.step];
    const fork =
      this.state === 'fork' && raw && isFork(raw)
        ? { prompt: raw.fork, options: raw.options.map((o) => ({ ...this.scaled(o), label: o.label, target: o.goal.target, metric: o.goal.metric })) }
        : null;
    return {
      def: this.def,
      hard: this.hard,
      stage: Math.min(this.step + 1, this.def.steps.length),
      stages: this.def.steps.length,
      current: s,
      value: this.value,
      daysLeft: s ? Math.max(0, Math.ceil(s.days - (minute - this.stageStart) / DAY)) : 0,
      state: this.state,
      fork,
    };
  }

  serialize(): StorySave {
    return { def: this.def, hard: this.hard, step: this.step, choices: { ...this.choices }, stageStart: this.stageStart, value: this.value, state: this.state };
  }

  static restore(s: StorySave): StoryRun {
    const r = new StoryRun(retranslateAll(s.def), s.hard, s.stageStart);
    r.step = s.step;
    r.choices = { ...s.choices };
    r.value = s.value;
    r.state = s.state;
    return r;
  }
}
