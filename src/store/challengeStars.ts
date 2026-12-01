import { CHALLENGES } from '../game/data/challenges';

/** Best stars earned per challenge, kept in this browser. */
const KEY = 'reis.challengeStars';

export function loadStars(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? (v as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/** Records a result; keeps the best. Returns true when it is a new best. */
export function recordStars(id: string, stars: number): boolean {
  const all = loadStars();
  if ((all[id] ?? 0) >= stars) return false;
  all[id] = stars;
  localStorage.setItem(KEY, JSON.stringify(all));
  return true;
}

/** Stars collected on the ready-made challenges, and how many there are to collect. */
export function starTotals(all = loadStars()): { got: number; max: number; daily: number } {
  const got = CHALLENGES.reduce((s, c) => s + (all[c.id] ?? 0), 0);
  const daily = Object.entries(all).filter(([k]) => k.startsWith('daily-')).reduce((s, [, v]) => s + v, 0);
  return { got, max: CHALLENGES.length * 3, daily };
}
