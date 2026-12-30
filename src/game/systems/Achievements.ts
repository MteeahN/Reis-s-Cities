import type { ServiceKind } from '../data/buildings';
import { LOCALE, tr } from '../../i18n';

/**
 * What achievements are judged on. Every field is measured from the running
 * city (see Game.achievementContext); nothing is granted on a timer or for free.
 */
export interface AchievementContext {
  population: number;
  happiness: number;
  unemploymentRate: number;
  roadLength: number;
  roadSegments: number;
  junctions: number;
  zonedCells: number;
  /** Active growable buildings per zone. */
  activeByZone: { residential: number; commercial: number; industrial: number };
  /** Highest level any active growable building has reached. */
  maxLevel: number;
  balance: number;
  /** Best daily net (income − expenses) among closed days, in TL. */
  bestDayNet: number;
  loansRepaid: number;
  powerServed: number;
  waterServed: number;
  sewageServed: number;
  /** Buildings lacking power or water right now. */
  utilityProblems: number;
  /** Service kinds with at least one active building. */
  services: ReadonlySet<ServiceKind>;
  tripsPerHour: number;
  congestedLength: number;
  /** Whole game days since the city was founded. */
  day: number;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  /** 0..1 toward the goal (1 = earned). */
  progress(c: AchievementContext): number;
}

const ratio = (v: number, goal: number) => Math.max(0, Math.min(1, v / goal));
const flag = (b: boolean) => (b ? 1 : 0);
const population = (n: number, title: string): AchievementDef => ({
  id: `pop_${n}`,
  title,
  description: tr`${n.toLocaleString(LOCALE)} nüfusa ulaş.`,
  progress: (c) => ratio(c.population, n),
});

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'first_road', title: tr('İlk Adım'), description: tr('İlk yolunu inşa et.'), progress: (c) => flag(c.roadSegments > 0) },
  { id: 'first_zone', title: tr('Planlamacı'), description: tr('İlk bölgeni çiz.'), progress: (c) => flag(c.zonedCells > 0) },
  { id: 'first_power', title: tr('Işıklar Yandı'), description: tr('Bir binaya elektrik ulaştır.'), progress: (c) => flag(c.powerServed > 0) },
  { id: 'first_water', title: tr('Musluktan Su'), description: tr('Bir binaya su ulaştır.'), progress: (c) => flag(c.waterServed > 0) },
  { id: 'first_residents', title: tr('Hoş Geldiniz'), description: tr('İlk sakinler şehre taşınsın.'), progress: (c) => flag(c.population >= 1) },
  population(100, tr('Kasaba')),
  population(500, tr('Küçük Şehir')),
  population(1000, tr('Şehir')),
  population(2500, tr('Büyük Şehir')),
  population(5000, tr('Metropol Adayı')),
  population(10000, tr('Metropol')),
  { id: 'road_5km', title: tr('Yol Ağı'), description: tr('Toplam 5 km yol inşa et.'), progress: (c) => ratio(c.roadLength, 5000) },
  { id: 'junctions_10', title: tr('Kavşak Ustası'), description: tr('10 kavşaklı bir yol ağı kur.'), progress: (c) => ratio(c.junctions, 10) },
  {
    id: 'mixed_city',
    title: tr('Karma Şehir'),
    description: tr('Konut, ticaret ve sanayi bölgelerinin hepsinde çalışan bina olsun.'),
    progress: (c) => (flag(c.activeByZone.residential > 0) + flag(c.activeByZone.commercial > 0) + flag(c.activeByZone.industrial > 0)) / 3,
  },
  { id: 'sewage', title: tr('Temiz Şehir'), description: tr('Atık suyu bir arıtma tesisinde topla.'), progress: (c) => flag(c.sewageServed > 0) },
  {
    id: 'services',
    title: tr('Kamu Hizmeti'),
    description: tr('Polis, itfaiye, sağlık ve eğitim binalarının hepsini çalıştır.'),
    progress: (c) => (['police', 'fire', 'health', 'education'] as const).filter((k) => c.services.has(k)).length / 4,
  },
  { id: 'level_3', title: tr('Gökdelen Çağı'), description: tr('Bir binayı 3. seviyeye çıkar.'), progress: (c) => (c.maxLevel >= 3 ? 1 : c.maxLevel >= 2 ? 0.5 : 0) },
  {
    id: 'no_outage',
    title: tr('Kesintisiz'),
    description: tr('500 nüfusu geçip hiçbir binayı elektriksiz veya susuz bırakma.'),
    progress: (c) => (c.utilityProblems > 0 ? 0 : ratio(c.population, 500)),
  },
  {
    id: 'happy',
    title: tr('Mutlu Şehir'),
    description: tr('500 nüfusla ortalama mutluluğu %75 üzerine çıkar.'),
    progress: (c) => (c.population >= 500 ? ratio(c.happiness, 75) : 0),
  },
  {
    id: 'full_employment',
    title: tr('Tam İstihdam'),
    description: tr('1.000 nüfusla işsizliği %5 altına indir.'),
    progress: (c) => flag(c.population >= 1000 && c.unemploymentRate < 0.05),
  },
  {
    id: 'smooth_traffic',
    title: tr('Akıcı Trafik'),
    description: tr('1.000 nüfusla hiçbir yolu kapasitesinin %90 üzerine çıkarmadan trafiği akıt.'),
    progress: (c) => flag(c.population >= 1000 && c.tripsPerHour > 0 && c.congestedLength === 0),
  },
  { id: 'profit_day', title: tr('Kârlı Gün'), description: tr('Bir günü ₺5.000 artıyla kapat.'), progress: (c) => ratio(c.bestDayNet, 5000) },
  { id: 'treasury', title: tr('Hazine Dolu'), description: tr('Bütçede ₺500.000 biriktir.'), progress: (c) => ratio(c.balance, 500_000) },
  { id: 'debt_free', title: tr('Borçsuz'), description: tr('Bir krediyi tamamen öde.'), progress: (c) => flag(c.loansRepaid > 0) },
  { id: 'week', title: tr('İlk Hafta'), description: tr('Şehrini 7 gün yönet.'), progress: (c) => ratio(c.day, 7) },
  { id: 'month', title: tr('Bir Ay'), description: tr('Şehrini 30 gün yönet.'), progress: (c) => ratio(c.day, 30) },
];

/**
 * Mission rewards: the treasury pays this many TL when the achievement is
 * earned, and the city gains the same amount / 100 as experience (XP).
 */
const REWARDS: Record<string, number> = {
  first_road: 1000,
  first_zone: 1000,
  first_power: 2000,
  first_water: 2000,
  first_residents: 1500,
  pop_100: 3000,
  pop_500: 6000,
  pop_1000: 10000,
  pop_2500: 20000,
  pop_5000: 35000,
  pop_10000: 60000,
  road_5km: 8000,
  junctions_10: 4000,
  mixed_city: 6000,
  sewage: 4000,
  services: 12000,
  level_3: 15000,
  no_outage: 10000,
  happy: 15000,
  full_employment: 15000,
  smooth_traffic: 15000,
  profit_day: 8000,
  treasury: 20000,
  debt_free: 5000,
  week: 3000,
  month: 12000,
};

export const rewardOf = (id: string): number => REWARDS[id] ?? 2000;
export const xpOf = (id: string): number => Math.round(rewardOf(id) / 100);

/** XP needed to reach each city level (level 1 needs 0). */
export const LEVEL_XP = [0, 30, 80, 160, 280, 450, 700, 1000, 1400, 1900, 2500];

export function cityLevel(xp: number): { level: number; xp: number; next: number | null; base: number } {
  let level = 1;
  for (let n = 1; n < LEVEL_XP.length; n++) if (xp >= LEVEL_XP[n]) level = n + 1;
  return { level, xp, base: LEVEL_XP[level - 1], next: LEVEL_XP[level] ?? null };
}

export interface EarnedAchievement {
  id: string;
  /** Game minutes since founding when it was earned. */
  at: number;
}

export interface AchievementsSave {
  earned: EarnedAchievement[];
}

export interface AchievementView {
  id: string;
  title: string;
  description: string;
  progress: number;
  earnedAt: number | null;
  /** TL paid when earned. */
  reward: number;
  xp: number;
}

/** Tracks which achievements this city has earned (saved with the city). */
export class Achievements {
  private readonly earned = new Map<string, number>();

  /** Evaluates every achievement; returns the ones earned just now. */
  evaluate(c: AchievementContext, gameMinutes: number): AchievementDef[] {
    const fresh: AchievementDef[] = [];
    for (const a of ACHIEVEMENTS) {
      if (this.earned.has(a.id)) continue;
      if (a.progress(c) >= 1) {
        this.earned.set(a.id, gameMinutes);
        fresh.push(a);
      }
    }
    return fresh;
  }

  has(id: string): boolean {
    return this.earned.has(id);
  }

  get count(): number {
    return this.earned.size;
  }

  /** Experience from every earned achievement. */
  get xp(): number {
    let sum = 0;
    for (const id of this.earned.keys()) sum += xpOf(id);
    return sum;
  }

  view(c: AchievementContext | null): AchievementView[] {
    return ACHIEVEMENTS.map((a) => {
      const at = this.earned.get(a.id);
      return {
        id: a.id,
        title: a.title,
        description: a.description,
        progress: at !== undefined ? 1 : c ? Math.min(0.99, a.progress(c)) : 0,
        earnedAt: at ?? null,
        reward: rewardOf(a.id),
        xp: xpOf(a.id),
      };
    });
  }

  serialize(): AchievementsSave {
    return { earned: [...this.earned].map(([id, at]) => ({ id, at })) };
  }

  restore(s: AchievementsSave): void {
    this.earned.clear();
    const known = new Set(ACHIEVEMENTS.map((a) => a.id));
    for (const e of s.earned) if (known.has(e.id) && Number.isFinite(e.at)) this.earned.set(e.id, e.at);
  }
}
