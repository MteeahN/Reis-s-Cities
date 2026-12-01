import { MAPS, type CoverKind, type MapKind } from './maps';
import { ZoneType } from './zones';

/** Special rules a challenge plays under (each changes a real part of the game). */
export interface ChallengeRules {
  /** Starting money (default ₺70.000). */
  budget?: number;
  /** The bank lends nothing. */
  noLoans?: boolean;
  /** Zones that may not be drawn. */
  banZones?: ZoneType[];
  /** Approval the mayor starts with (default 60). */
  approval?: number;
}

export type GoalMetric = 'population' | 'jobs' | 'approval' | 'happiness' | 'balance';

export interface ChallengeDef {
  id: string;
  name: string;
  description: string;
  map: MapKind;
  cover: CoverKind;
  seed: number;
  rules: ChallengeRules;
  /** What to reach, and the value for each star (one, two, three). */
  goal: { metric: GoalMetric; tiers: [number, number, number] };
  /** Game days allowed. */
  days: number;
}

export const METRIC_LABEL: Record<GoalMetric, string> = { population: 'Nüfus', jobs: 'İş', approval: 'Onay', happiness: 'Mutluluk', balance: 'Kasa' };
export const METRIC_UNIT: Record<GoalMetric, string> = { population: 'kişi', jobs: 'iş', approval: '%', happiness: '%', balance: '₺' };

/** A goal value as shown: %60, ₺25.000 or 300 kişi. */
export const metricValue = (m: GoalMetric, v: number): string => (m === 'approval' || m === 'happiness' ? `%${v}` : m === 'balance' ? `₺${v.toLocaleString('tr-TR')}` : `${v.toLocaleString('tr-TR')} ${METRIC_UNIT[m]}`);

/** The rules in words (cards, the in-game goal panel). */
export function ruleLines(r: ChallengeRules): string[] {
  const out: string[] = [];
  if (r.budget !== undefined) out.push(`Başlangıç parası ₺${r.budget.toLocaleString('tr-TR')}`);
  if (r.noLoans) out.push('Kredi yok');
  if (r.banZones?.length) out.push(`Yasak bölge: ${r.banZones.map((z) => ({ [ZoneType.Residential]: 'konut', [ZoneType.Commercial]: 'ticaret', [ZoneType.Industrial]: 'sanayi', [ZoneType.Office]: 'ofis' })[z as 1 | 2 | 3 | 4]).join(', ')}`);
  if (r.approval !== undefined) out.push(`Onay %${r.approval} ile başlar`);
  return out;
}

export const goalLine = (g: ChallengeDef['goal'], days: number) => {
  const v = (x: number) => metricValue(g.metric, x);
  return `${days} günde ${METRIC_LABEL[g.metric].toLocaleLowerCase('tr-TR')}: ★ ${v(g.tiers[0])} · ★★ ${v(g.tiers[1])} · ★★★ ${v(g.tiers[2])}`;
};

/** Ready-made crises. */
export const CHALLENGES: readonly ChallengeDef[] = [
  { id: 'empty_coffers', name: 'Kasa boş', description: 'Önceki yönetim kasayı boşaltmış, banka da kapıyı kapattı. Az parayla büyü.', map: 'river', cover: 'natural', seed: 1101, rules: { budget: 18000, noLoans: true }, goal: { metric: 'population', tiers: [250, 500, 900] }, days: 25 },
  { id: 'trust_crisis', name: 'Güven bunalımı', description: 'Halk belediyeye küsmüş. Onayı yeniden kazan; %20’nin altında kalırsan görevden alınırsın.', map: 'plains', cover: 'natural', seed: 2202, rules: { approval: 32 }, goal: { metric: 'approval', tiers: [50, 62, 75] }, days: 20 },
  { id: 'no_smoke', name: 'Bacasız şehir', description: 'Sanayi bölgesi yasak. İşleri ticaret ve ofislerle yarat.', map: 'lakes', cover: 'natural', seed: 3303, rules: { banZones: [ZoneType.Industrial] }, goal: { metric: 'jobs', tiers: [120, 300, 600] }, days: 30 },
  { id: 'deep_woods', name: 'Ormanın ortasında', description: 'Sık ormanın içinde, kısıtlı bütçeyle bir kasaba kur.', map: 'highlands', cover: 'forest', seed: 4404, rules: { budget: 40000 }, goal: { metric: 'population', tiers: [200, 450, 800] }, days: 25 },
  { id: 'bay_boom', name: 'Körfez patlaması', description: 'Körfez kıyısında hızlı büyüme: ama halk mutlu kalmalı.', map: 'bay', cover: 'clear', seed: 5505, rules: {}, goal: { metric: 'happiness', tiers: [60, 70, 80] }, days: 20 },
  { id: 'delta_jobs', name: 'Delta limanı', description: 'İki kolun arasında iş merkezi kur; kredi alma, kendi paranla yap.', map: 'delta', cover: 'natural', seed: 6606, rules: { noLoans: true, budget: 50000 }, goal: { metric: 'jobs', tiers: [150, 350, 700] }, days: 30 },
];

function hashText(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * The daily challenge: built from the date alone, so everyone playing that day
 * gets the same map, seed, rules and goal; a new one comes at midnight.
 */
export function dailyChallenge(key = dayKey()): ChallengeDef {
  const h = hashText(key);
  const pick = <T>(list: readonly T[], salt: number) => list[(Math.imul(h ^ salt, 2654435761) >>> 0) % list.length];
  const map = pick(MAPS, 1).id;
  const cover = pick(['natural', 'natural', 'clear', 'forest'] as const, 2);
  const rules = pick<ChallengeRules>([{ budget: 25000 }, { noLoans: true }, { approval: 40 }, { banZones: [ZoneType.Industrial] }, { budget: 35000, noLoans: true }, { approval: 45, budget: 45000 }], 3);
  const goal = pick<ChallengeDef['goal']>([
    { metric: 'population', tiers: [250, 500, 900] },
    { metric: 'jobs', tiers: [120, 280, 550] },
    { metric: 'happiness', tiers: [60, 70, 80] },
  ], 4);
  const days = pick([20, 25, 30], 5);
  return { id: `daily-${key}`, name: `Günün meydan okuması (${key.split('-').reverse().join('.')})`, description: 'Bugün herkes aynı harita ve kurallarla oynuyor. Gece yarısı yenilenir.', map, cover, seed: h % 999_999_999, rules, goal, days };
}

/** Stars for a value: how many tiers it reaches. */
export const starsFor = (g: ChallengeDef['goal'], value: number): number => g.tiers.filter((t) => value >= t).length;
