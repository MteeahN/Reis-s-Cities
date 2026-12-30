import type { StatsSample } from './StatsHistory';
import { LOCALE, tr } from '../../i18n';

const DAY = 1440;
const n = (v: number) => Math.round(Math.abs(v)).toLocaleString(LOCALE);
const pct = (v: number) => tr`%${Math.round(v * 100)}`;
const money = (v: number) => tr`₺${n(v)}`;

/**
 * Headlines for the news ticker, from the city's recorded statistics: what
 * changed over the last game day (people, jobs, happiness, unemployment,
 * traffic, crime) and how the books stand. Only changes that really happened
 * are reported; with less than a few hours of history there is no news.
 */
export function cityNews(samples: readonly StatsSample[]): string[] {
  if (samples.length < 2) return [];
  const last = samples[samples.length - 1];
  // The sample a day ago (or the oldest one, for a city younger than a day).
  let prev = samples[0];
  for (let k = samples.length - 1; k >= 0; k--)
    if (samples[k].t <= last.t - DAY) {
      prev = samples[k];
      break;
    }
  const span = last.t - prev.t;
  if (span < 6 * 60) return [];
  const when = span >= DAY - 60 ? tr('bir günde') : tr`son ${Math.round(span / 60)} saatte`;
  const out: string[] = [];

  const dp = last.population - prev.population;
  if (Math.round(dp) >= 1) out.push(tr`Şehir ${when} ${n(dp)} kişi büyüdü; nüfus ${n(last.population)}`);
  else if (Math.round(dp) <= -1) out.push(tr`Şehir ${when} ${n(dp)} kişi kaybetti; nüfus ${n(last.population)}`);

  const dj = last.jobs - prev.jobs;
  if (Math.round(dj) >= 5) out.push(tr`${n(dj)} yeni iş açıldı`);
  else if (Math.round(dj) <= -5) out.push(tr`${n(dj)} iş kapandı`);

  const du = last.unemployment - prev.unemployment;
  if (last.population >= 30) {
    if (du <= -0.03) out.push(tr`İşsizlik ${pct(prev.unemployment)} oranından ${pct(last.unemployment)} oranına düştü`);
    else if (du >= 0.03) out.push(tr`İşsizlik ${pct(last.unemployment)} oranına çıktı`);
    else if (last.unemployment >= 0.12) out.push(tr`İşsizlik hâlâ ${pct(last.unemployment)}: iş yeri bölgeleri bekleniyor`);
  }

  const dh = last.happiness - prev.happiness;
  if (last.population >= 10) {
    if (dh >= 3) out.push(tr`Halkın mutluluğu arttı: %${Math.round(prev.happiness)} → %${Math.round(last.happiness)}`);
    else if (dh <= -3) out.push(tr`Halkın mutluluğu düştü: %${Math.round(prev.happiness)} → %${Math.round(last.happiness)}`);
  }

  const net = last.income - last.expenses;
  if (Math.abs(net) >= 50) out.push(net > 0 ? tr`Belediye kasası günde ${money(net)} artıda` : tr`Belediye günde ${money(net)} açık veriyor`);

  if (last.congestion >= 0.8) out.push(tr`Trafik sıkışık: ana yollar kapasitesinin ${pct(last.congestion)} dolu`);
  const dc = last.commuteMinutes - prev.commuteMinutes;
  if (prev.commuteMinutes > 0 && Math.abs(dc) >= 2) out.push(tr`İşe gidiş ortalama ${Math.round(last.commuteMinutes)} dakika (${dc > 0 ? '+' : '−'}${Math.round(Math.abs(dc))} dk)`);

  const dr = last.crime - prev.crime;
  if (last.population >= 50 && dr >= 5) out.push(tr('Suç oranı yükseliyor: polis kapsamı yetersiz olabilir'));
  if (last.population >= 50 && last.health < 40) out.push(tr`Halk sağlığı zayıf (%${Math.round(last.health)}): hastane ve temiz su gerek`);

  return out;
}
