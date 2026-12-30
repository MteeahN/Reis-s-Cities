import type { ToolId } from '../core/events';
import type { TaxKind } from '../data/economy';
import type { PopulationStats } from '../simulation/CitySimulation';
import type { Demand } from '../simulation/Demand';
import { LOCALE, tr } from '../../i18n';

/**
 * Advisors: what the city needs most right now, worked out from the
 * simulation's own numbers, each with the tool that fixes it. Nothing here
 * is invented — every item states the measured figure it reacts to.
 */

export type AdviceLevel = 'high' | 'medium' | 'low';

export interface Advice {
  id: string;
  level: AdviceLevel;
  /** Which advisor speaks. */
  advisor: string;
  title: string;
  text: string;
  /** The measured figure behind it. */
  metric: string;
  /** Tool to open for the fix (none: use the panels). */
  tool?: ToolId;
}

export interface AdviceContext {
  stats: PopulationStats;
  /** Zone demand, 0–100 per zone. */
  demand: Demand;
  taxRates: Record<TaxKind, number>;
  inDebt: boolean;
  /** Projected net per day (₺). */
  dailyNet: number;
  /** Buses bought and the bus depots' room for them (optional). */
  buses?: { bought: number; depotCapacity: number };
}

const n = (v: number) => Math.round(v).toLocaleString(LOCALE);
const pct = (v: number) => tr`%${Math.round(v * 100)}`;
const ORDER: Record<AdviceLevel, number> = { high: 0, medium: 1, low: 2 };

export function cityAdvice(c: AdviceContext): Advice[] {
  const s = c.stats;
  const out: Advice[] = [];
  const add = (a: Advice) => out.push(a);
  const pop = s.total;

  if (s.approval && s.approval.daysLeft !== null) add({ id: 'approval', level: 'high', advisor: tr('Danışman'), title: tr('Görevden alınabilirsiniz'), text: tr('Onayınız %20\'nin altında. İşsizliği, altyapısız evleri ve çöpü çözün ya da vergileri düşürün; üst çubuktaki Onay\'ın üstüne gelince nedenleri görünür.'), metric: tr`%${Math.round(s.approval.value)} onay, ${s.approval.daysLeft} gün kaldı`, tool: 'select' });
  else if (s.approval && s.approval.value < 30) add({ id: 'approval-low', level: 'medium', advisor: tr('Danışman'), title: tr('Onay düşük'), text: tr('Onay %20\'nin altında bir ay kalırsa meclis sizi görevden alır.'), metric: tr`%${Math.round(s.approval.value)} onay`, tool: 'select' });
  if (s.problems.power > 0) add({ id: 'power', level: 'high', advisor: tr('Altyapı'), title: tr('Elektriksiz binalar'), text: tr('Bir santral (ör. rüzgâr türbini) kurun ve mahalleye kadar elektrik hattı çekin: hat, binaya yakın geçmeli. Elektriksiz binalar zamanla terk edilir.'), metric: tr`${n(s.problems.power)} bina elektriksiz`, tool: 'power' });
  if (s.problems.water > 0) add({ id: 'water', level: 'high', advisor: tr('Altyapı'), title: tr('Susuz binalar'), text: tr('Bir su kulesi ya da kıyıya su pompası kurun ve evlere kadar su borusu döşeyin: boru, binaya 2 hücre yakın geçmeli.'), metric: tr`${n(s.problems.water)} bina susuz`, tool: 'water' });
  if (s.problems.sewage > 0) add({ id: 'sewage', level: 'medium', advisor: tr('Altyapı'), title: tr('Atık su gitmiyor'), text: tr('Bir atık su tesisi kurun ve binalara kadar boruyla bağlayın.'), metric: tr`${n(s.problems.sewage)} bina atık susuz`, tool: 'water' });
  if (s.problems.burning > 0) add({ id: 'fire', level: 'high', advisor: tr('Güvenlik'), title: tr('Yangın var'), text: tr('İtfaiye kapsaması olmayan yerlerde yangın büyür. İtfaiye istasyonu kurun.'), metric: tr`${n(s.problems.burning)} bina yanıyor`, tool: 'services' });
  if (s.garbage && s.garbage.ratio < 1) add({ id: 'garbage-disposal', level: 'high', advisor: tr('Altyapı'), title: tr('Çöp birikiyor'), text: tr('Toplanan çöp gidecek yer bulamıyor: bir çöp sahası ya da yakma tesisi kurun (Hizmetler → Çöp). Dolan sahalar çöp almaz.'), metric: tr`${s.garbage.collected.toFixed(1)} t toplanıyor, ${s.garbage.capacity} t kapasite`, tool: 'services' });
  else if (s.garbage && s.garbage.landfillSize > 0 && s.garbage.landfillUsed / s.garbage.landfillSize > 0.85) add({ id: 'landfill-full', level: 'medium', advisor: tr('Altyapı'), title: tr('Çöp sahası dolmak üzere'), text: tr('Yeni bir çöp sahası ya da yakma tesisi kurun; dolu saha çöp almaz.'), metric: tr`%${Math.round((s.garbage.landfillUsed / s.garbage.landfillSize) * 100)} dolu`, tool: 'services' });
  if (s.problems.garbage > 0) add({ id: 'garbage', level: 'medium', advisor: tr('Altyapı'), title: tr('Çöp toplanmıyor'), text: tr('Çöp toplama tesisi kurun ve çöpün gideceği bir saha olsun; toplanmayan çöp arazi değerini ve sağlığı düşürür.'), metric: tr`${n(s.problems.garbage)} bina`, tool: 'services' });

  if (pop >= 50 && s.unemploymentRate > 0.1) add({ id: 'jobs', level: 'high', advisor: tr('Ekonomi'), title: tr('İşsizlik yüksek'), text: tr('Ticaret, ofis ya da sanayi bölgesi açın; işsiz sakinler şehirden taşınır.'), metric: tr`${n(s.unemployed)} işsiz (${pct(s.unemploymentRate)})`, tool: 'zone' });
  const vacancies = s.vacancies.reduce((a, b) => a + b, 0);
  if (pop >= 50 && vacancies > 40 && s.unemploymentRate < 0.04) add({ id: 'workers', level: 'medium', advisor: tr('Ekonomi'), title: tr('İşyerleri çalışan bulamıyor'), text: tr('Konut bölgesi açın ya da eğitim binaları kurun (boş işlerin bir kısmı eğitim istiyor).'), metric: tr`${n(vacancies)} boş iş`, tool: 'zone' });
  if (c.demand.residential > 60 && s.vacantHomes < 5) add({ id: 'housing', level: 'medium', advisor: tr('İmar'), title: tr('Konut talebi yüksek'), text: tr('Yeni konut bölgesi açın; boş ev yokken kimse taşınamaz.'), metric: tr`talep %${Math.round(c.demand.residential)}, boş ev ${n(s.vacantHomes)}`, tool: 'zone' });
  if (pop >= 100 && c.demand.commercial > 60) add({ id: 'shops', level: 'low', advisor: tr('İmar'), title: tr('Dükkân talebi yüksek'), text: tr('Ticaret bölgesi açın; sakinler alışveriş edecek yer arıyor.'), metric: tr`talep %${Math.round(c.demand.commercial)}`, tool: 'zone' });
  if (pop >= 100 && c.demand.industrial > 60) add({ id: 'industry', level: 'low', advisor: tr('İmar'), title: tr('Sanayi talebi yüksek'), text: tr('Konutlardan uzak bir sanayi bölgesi açın.'), metric: tr`talep %${Math.round(c.demand.industrial)}`, tool: 'zone' });
  if (pop >= 300 && c.demand.office > 60) add({ id: 'office', level: 'low', advisor: tr('İmar'), title: tr('Ofis talebi yüksek'), text: tr('Eğitimli çalışanlar için ofis bölgesi açın.'), metric: tr`talep %${Math.round(c.demand.office)}`, tool: 'zone' });

  if (pop >= 300) {
    const svc: [keyof PopulationStats['coverage'], string, string][] = [
      ['police', tr('Güvenlik'), tr('Polis karakolu')],
      ['fire', tr('Güvenlik'), tr('İtfaiye istasyonu')],
      ['health', tr('Sağlık'), tr('Sağlık ocağı ya da hastane')],
      ['education', tr('Eğitim'), tr('Okul')],
    ];
    for (const [k, advisor, what] of svc) {
      const cov = s.coverage[k];
      if (cov < 0.5) add({ id: `cover-${k}`, level: cov < 0.25 ? 'medium' : 'low', advisor, title: tr`${what} eksik`, text: tr`${what} kurun; kapsama dışındaki sakinler daha mutsuz.`, metric: tr`nüfusun ${pct(1 - cov)}'i kapsama dışında`, tool: 'services' });
    }
  }
  if (pop >= 100 && s.crime > 40) add({ id: 'crime', level: 'medium', advisor: tr('Güvenlik'), title: tr('Suç artıyor'), text: tr('Polis kapsamasını genişletin; işsizlik de suçu artırır.'), metric: tr`suç ${n(s.crime)}/100`, tool: 'services' });
  if (pop >= 100 && s.health < 45) add({ id: 'health', level: 'medium', advisor: tr('Sağlık'), title: tr('Halk sağlığı kötü'), text: tr('Sağlık hizmeti kurun, kirliliği konutlardan uzak tutun.'), metric: tr`sağlık ${n(s.health)}/100`, tool: 'services' });
  if (pop >= 100 && s.traffic.congestion > 0.45) add({ id: 'traffic', level: 'medium', advisor: tr('Ulaşım'), title: tr('Trafik sıkışık'), text: tr('Yoğun kavşaklara lamba ya da döner kavşak kurun, ana akslar için daha geniş yollar yapın.'), metric: tr`yoğunluk ${pct(s.traffic.congestion)}`, tool: 'traffic' });
  if (pop >= 100 && s.noise > 45) add({ id: 'noise', level: 'low', advisor: tr('Sağlık'), title: tr('Gürültü yüksek'), text: tr('Sanayiyi ve geniş yolları konutlardan uzaklaştırın; parklar gürültüyü azaltmaz ama mutluluğu artırır.'), metric: tr`gürültü ${n(s.noise)}/100`, tool: 'zone' });
  if (c.buses && c.buses.bought > c.buses.depotCapacity) add({ id: 'depot', level: 'medium', advisor: tr('Ulaşım'), title: c.buses.depotCapacity === 0 ? tr('Otobüs garajı yok') : tr('Otobüs garajları dolu'), text: tr('Otobüsler yalnız garajda yeri olunca çalışır. Toplu taşıma aracından bir otobüs garajı kurun.'), metric: tr`${n(c.buses.bought)} otobüs, garajlarda ${n(c.buses.depotCapacity)} yer`, tool: 'transit' });
  const pk = s.parking;
  if (pop >= 100 && pk && (pk.unmet >= 5 || pk.illegal >= 40)) add({ id: 'parking', level: pk.unmet >= 20 ? 'medium' : 'low', advisor: tr('Ulaşım'), title: tr('Park yeri yetmiyor'), text: tr('Kalabalık sokaklara açık ya da katlı otopark kurun, ya da otoparklı sokak / cadde yapın. Kaçak park edenlere polis olan yerlerde ceza kesilir.'), metric: tr`${n(pk.illegal)} kaçak park, ${n(pk.unmet)} araç yer bulamıyor`, tool: 'road' });
  if (s.abandoned > 0) add({ id: 'abandoned', level: 'medium', advisor: tr('İmar'), title: tr('Terk edilmiş binalar'), text: tr('Binaların yol erişimi, elektrik ve suyu olduğundan emin olun; terk edilen binalar bir süre sonra yıkılır.'), metric: tr`${n(s.abandoned)} bina`, tool: 'select' });

  if (c.inDebt) add({ id: 'debt', level: 'high', advisor: tr('Bütçe'), title: tr('Kasa eksiye düştü'), text: tr('Vergileri artırın, gereksiz binaları yıkın ya da Bütçe sekmesinden kredi alın.'), metric: tr`günlük net ${c.dailyNet >= 0 ? '+' : ''}${n(c.dailyNet)} ₺` });
  else if (c.dailyNet < 0 && pop >= 50) add({ id: 'deficit', level: 'medium', advisor: tr('Bütçe'), title: tr('Bütçe açık veriyor'), text: tr('Giderler gelirleri aşıyor: vergileri biraz artırın ya da bakımı pahalı yapıları gözden geçirin.'), metric: tr`günlük net ${n(c.dailyNet)} ₺` });
  const maxTax = Math.max(c.taxRates.residential, c.taxRates.commercial, c.taxRates.industrial);
  if (pop >= 50 && maxTax >= 14) add({ id: 'tax', level: 'low', advisor: tr('Bütçe'), title: tr('Vergiler yüksek'), text: tr('Yüksek vergi mutluluğu ve talebi düşürür.'), metric: tr`en yüksek vergi %${maxTax}` });

  if (pop >= 50 && s.happiness < 45) {
    const worst = [...s.happinessFactors].sort((a, b) => a.value - b.value).slice(0, 2).map((f) => f.label.toLocaleLowerCase(LOCALE));
    add({ id: 'happiness', level: s.happiness < 35 ? 'high' : 'medium', advisor: tr('Halkla ilişkiler'), title: tr('Sakinler mutsuz'), text: tr`Mutluluğu en çok aşağı çekenler: ${worst.join(', ')}.`, metric: tr`mutluluk ${n(s.happiness)}/100` });
  }
  return out.sort((a, b) => ORDER[a.level] - ORDER[b.level]);
}
