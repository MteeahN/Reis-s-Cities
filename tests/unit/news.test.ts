import { describe, expect, it } from 'vitest';
import { cityNews } from '../../src/game/systems/News';
import type { StatsSample } from '../../src/game/systems/StatsHistory';

const sample = (t: number, p: Partial<StatsSample> = {}): StatsSample => ({
  t,
  population: 200,
  happiness: 60,
  balance: 10000,
  income: 500,
  expenses: 500,
  unemployment: 0.05,
  jobs: 100,
  congestion: 0.3,
  commuteMinutes: 10,
  health: 70,
  crime: 10,
  residential: 10,
  commercial: 4,
  industrial: 3,
  ...p,
});

describe('News ticker', () => {
  it('reports what changed over the last day, and nothing when nothing did', () => {
    const quiet = [sample(0), sample(720), sample(1440)];
    expect(cityNews(quiet)).toEqual([]);
    const busy = [sample(0), sample(720, { population: 220 }), sample(1440, { population: 239, jobs: 130, unemployment: 0.15, happiness: 52, income: 900, congestion: 0.9 })];
    const news = cityNews(busy);
    expect(news[0]).toBe('Şehir bir günde 39 kişi büyüdü; nüfus 239');
    expect(news).toContain('30 yeni iş açıldı');
    expect(news.some((s) => s.startsWith('İşsizlik %15'))).toBe(true);
    expect(news.some((s) => s.startsWith('Halkın mutluluğu düştü'))).toBe(true);
    expect(news).toContain('Belediye kasası günde ₺400 artıda');
    expect(news.some((s) => s.startsWith('Trafik sıkışık'))).toBe(true);
  });

  it('compares with the sample a day back, and stays quiet for a city only hours old', () => {
    expect(cityNews([sample(0), sample(120, { population: 260 })])).toEqual([]);
    const news = cityNews([sample(0, { population: 10 }), sample(1440, { population: 100 }), sample(2880, { population: 90 })]);
    expect(news[0]).toBe('Şehir bir günde 10 kişi kaybetti; nüfus 90');
    const young = cityNews([sample(0, { population: 0 }), sample(480, { population: 12 })]);
    expect(young[0]).toBe('Şehir son 8 saatte 12 kişi büyüdü; nüfus 12');
  });
});
