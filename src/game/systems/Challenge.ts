import { starsFor, type ChallengeDef } from '../data/challenges';
import { retranslateAll } from '../../i18n';

const DAY = 1440;

export interface ChallengeSave {
  def: ChallengeDef;
  startMinute: number;
  best: number;
  value: number;
  finished: boolean;
}

export interface ChallengeView {
  def: ChallengeDef;
  /** Current value of the goal's metric. */
  value: number;
  /** Stars earned so far (the best the goal has reached). */
  stars: number;
  daysLeft: number;
  finished: boolean;
}

/**
 * A challenge being played: its goal is measured from the city every game
 * hour; the stars are the highest tier the value has reached. It ends when
 * time runs out or all three stars are earned.
 */
export class ChallengeRun {
  best = 0;
  value = 0;
  finished = false;

  constructor(
    readonly def: ChallengeDef,
    readonly startMinute: number,
  ) {}

  /** Measures the goal; true when this call ended the challenge. */
  update(value: number, minute: number): boolean {
    if (this.finished) return false;
    this.value = value;
    this.best = Math.max(this.best, starsFor(this.def.goal, value));
    if (this.best === 3 || minute - this.startMinute >= this.def.days * DAY) {
      this.finished = true;
      return true;
    }
    return false;
  }

  daysLeft(minute: number): number {
    return Math.max(0, Math.ceil(this.def.days - (minute - this.startMinute) / DAY));
  }

  view(minute: number): ChallengeView {
    return { def: this.def, value: this.value, stars: this.best, daysLeft: this.daysLeft(minute), finished: this.finished };
  }

  serialize(): ChallengeSave {
    return { def: this.def, startMinute: this.startMinute, best: this.best, value: this.value, finished: this.finished };
  }

  static restore(s: ChallengeSave): ChallengeRun {
    const r = new ChallengeRun(retranslateAll(s.def), s.startMinute);
    r.best = s.best;
    r.value = s.value;
    r.finished = s.finished;
    return r;
  }
}
