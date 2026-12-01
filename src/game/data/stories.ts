import type { ChallengeRules, GoalMetric } from './challenges';
import type { CoverKind, MapKind } from './maps';
import { ARCH_STYLES, type ArchStyle } from './styles';

/** One stage of a story: a goal to reach in time, and money granted when it is reached. */
export interface StoryStage {
  title: string;
  text: string;
  goal: { metric: GoalMetric; target: number };
  days: number;
  reward: number;
}

/** A crossroads: the player picks one of two paths (each a stage with its own goal, time and reward). */
export interface StoryFork {
  fork: string;
  options: [StoryStage & { label: string }, StoryStage & { label: string }];
}

export interface StoryDef {
  id: string;
  name: string;
  intro: string;
  map: MapKind;
  cover: CoverKind;
  seed: number;
  rules: ChallengeRules;
  steps: (StoryStage | StoryFork)[];
}

export const isFork = (s: StoryStage | StoryFork): s is StoryFork => 'fork' in s;

export const STORIES: readonly StoryDef[] = [
  {
    id: 'burning_coffers',
    name: 'Kasa yanıyor',
    intro: 'Seçimi kazandınız ama kasada para yok, giderler gelirden fazla. Önce kanamayı durdurun, sonra yolunuzu seçin.',
    map: 'river',
    cover: 'natural',
    seed: 7001,
    rules: { budget: 14000, approval: 52 },
    steps: [
      { title: 'Kanamayı durdur', text: 'Kasayı ₺25.000’e çıkarın: vergileri ve gereksiz giderleri gözden geçirin.', goal: { metric: 'balance', target: 25000 }, days: 12, reward: 5000 },
      { title: 'Halkı yatıştır', text: 'Kemer sıkma halkı üzdü. Mutluluğu %55’e getirin.', goal: { metric: 'happiness', target: 55 }, days: 12, reward: 8000 },
      {
        fork: 'Banka yeni bir anlaşma öneriyor, halk ise hizmet bekliyor. Hangisini seçeceksiniz?',
        options: [
          { label: 'Bankayla anlaş', title: 'Sağlam kasa', text: 'Kasada ₺80.000 biriktirin: banka şehre güvensin.', goal: { metric: 'balance', target: 80000 }, days: 20, reward: 30000 },
          { label: 'Halkın yanında dur', title: 'Halkın başkanı', text: 'Onayınızı %70’e çıkarın: hizmet ve fermanlarla halkı kazanın.', goal: { metric: 'approval', target: 70 }, days: 20, reward: 15000 },
        ],
      },
    ],
  },
  {
    id: 'village_to_town',
    name: 'Köyden kasabaya',
    intro: 'Küçük bir köy, büyük hayaller. Köyü büyütün, iş yaratın ve kasabanın nasıl bir yer olacağına karar verin.',
    map: 'plains',
    cover: 'natural',
    seed: 7002,
    rules: {},
    steps: [
      { title: 'İlk sakinler', text: '150 kişiye ulaşın: yol, konut, elektrik ve su.', goal: { metric: 'population', target: 150 }, days: 10, reward: 10000 },
      { title: 'Ekmek kapısı', text: '120 iş açın: ticaret ve sanayi bölgeleri.', goal: { metric: 'jobs', target: 120 }, days: 12, reward: 15000 },
      {
        fork: 'Kasaba büyüyor. Fabrikalarla mı büyüsün, yeşil ve huzurlu mu kalsın?',
        options: [
          { label: 'Sanayi kasabası', title: 'Fabrika bacaları', text: '450 iş: sanayi ve ticaretle büyüyün.', goal: { metric: 'jobs', target: 450 }, days: 22, reward: 40000 },
          { label: 'Yeşil kasaba', title: 'Huzurlu sokaklar', text: 'Mutluluğu %72’ye çıkarın: parklar, hizmetler, sessiz mahalleler.', goal: { metric: 'happiness', target: 72 }, days: 22, reward: 25000 },
        ],
      },
    ],
  },
  {
    id: 'migration_wave',
    name: 'Göç dalgası',
    intro: 'Kıyıya her gün yeni aileler geliyor. Onlara yer açın, düzeni koruyun ve kapıların ne kadar açık kalacağına karar verin.',
    map: 'coast',
    cover: 'natural',
    seed: 7003,
    rules: { budget: 60000 },
    steps: [
      { title: 'Yer açın', text: '300 kişiyi barındırın.', goal: { metric: 'population', target: 300 }, days: 12, reward: 12000 },
      { title: 'Düzeni koru', text: 'Kalabalığa rağmen mutluluk %58 olsun.', goal: { metric: 'happiness', target: 58 }, days: 10, reward: 12000 },
      {
        fork: 'Göç sürüyor. Kapıları sonuna kadar mı açacaksınız, yoksa önce düzeni mi pekiştireceksiniz?',
        options: [
          { label: 'Kapıları aç', title: 'Herkese yer var', text: '900 kişiye ulaşın.', goal: { metric: 'population', target: 900 }, days: 22, reward: 40000 },
          { label: 'Önce düzen', title: 'Güvenilir belediye', text: 'Onayınızı %68’e çıkarın.', goal: { metric: 'approval', target: 68 }, days: 16, reward: 25000 },
        ],
      },
    ],
  },
];

/** Hard stories: less time and smaller grants. */
export const HARD = { days: 0.7, reward: 0.5 };

// ---------------------------------------------------------------- career

/** The mayor's titles by population (career mode). */
export const CAREER_TITLES: { min: number; name: string }[] = [
  { min: 0, name: 'Muhtar' },
  { min: 500, name: 'Belde Başkanı' },
  { min: 2000, name: 'Kasaba Belediye Başkanı' },
  { min: 5000, name: 'Belediye Başkanı' },
  { min: 10000, name: 'Büyükşehir Belediye Başkanı' },
];

/** How many architectural styles open at each title (the main style is open from the start). */
const STYLES_AT = [1, 3, 5, 7, ARCH_STYLES.length];

export function careerTitle(population: number): { index: number; name: string; next: { min: number; name: string } | null } {
  let i = 0;
  while (i + 1 < CAREER_TITLES.length && population >= CAREER_TITLES[i + 1].min) i++;
  return { index: i, name: CAREER_TITLES[i].name, next: CAREER_TITLES[i + 1] ?? null };
}

/** Styles open at a title: the main style first, then the others in catalogue order. */
export function careerStyles(main: ArchStyle, titleIndex: number): ArchStyle[] {
  const order = [main, ...ARCH_STYLES.filter((s) => s !== main)];
  return order.slice(0, STYLES_AT[Math.min(titleIndex, STYLES_AT.length - 1)]);
}

/** The population a style opens at (career), or 0 when it is open from the start. */
export function styleOpensAt(main: ArchStyle, style: ArchStyle): number {
  for (let i = 0; i < CAREER_TITLES.length; i++) if (careerStyles(main, i).includes(style)) return CAREER_TITLES[i].min;
  return Infinity;
}
