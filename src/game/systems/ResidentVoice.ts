import { getBuilding } from '../data/buildings';
import type { PlacedBuilding } from '../entities/building/BuildingRegistry';
import type { City } from './City';

/** Lines people say, by what is on their mind (several each, one picked per building). */
const LINES: Record<string, string[]> = {
  power: ['Akşam oldu, mum ışığında oturuyoruz. Elektrik ne zaman gelecek?', 'Buzdolabı yine durdu; elektrik olmadan nasıl yaşayalım?'],
  water: ['Musluktan su akmıyor; komşudan bidonla taşıyoruz.', 'Çocukları yıkayacak su bile yok.'],
  garbage: ['Çöpler kapının önünde birikiyor, kokusu her yere sinmiş.', 'Çöp kamyonu bu sokağa hiç uğramıyor mu?'],
  parking: ['Akşam park yeri bulamayıp üç sokak öteye bırakıyorum arabayı.', 'Kaldırıma park eden yüzünden bebek arabasıyla geçemiyoruz.'],
  commute: ['İşe gitmek bir saat sürüyor; trafikte ömrümüz geçiyor.', 'Sabahları otobüs de araba da dolu, işe hep geç kalıyorum.'],
  noise: ['Gece gündüz gürültü; pencereyi açamıyoruz.', 'Yoldan geçen kamyonlar camları titretiyor.'],
  heritage: ['Dedemin evi sit alanı ilan edildi; artık kimse yıkamaz.', 'Bu sokağın eski hâli korunuyor, ne güzel.'],
  happy: ['Merdivendeki saksıyı kim sulayacak diye komşularla tartışıyoruz; başka derdimiz yok.', 'Fırın köşede, park karşıda; burada oturmak güzel.', 'Akşamları balkonda çay içip sokağı seyrediyoruz.'],
  work: ['Siparişler yetişmiyor, iki kişi daha alacağız.', 'Müşteri iyi, ama otopark olsa daha çok gelen olurdu.', 'Mahallenin esnafı birbirini tanır; işler fena değil.'],
};

/**
 * Something a resident (or, at a workplace, a worker) says, from how the
 * place is doing: its first real trouble (no power, no water, garbage,
 * parking, a long commute, noise), else something content. Stable for a
 * building (picked by its id), so the panel doesn't flicker.
 */
export function residentQuote(b: PlacedBuilding, home: boolean, city: City, parking: { unmet: number; illegal: number } | null): string | null {
  if (!b.zone || b.state !== 'active' || b.occupants === 0) return null;
  const def = getBuilding(b.defId);
  const u = city.utilities;
  let topic = home ? 'happy' : 'work';
  if (b.heritage) topic = 'heritage';
  else if (def.electricity > 0 && !u.power.has(b.id)) topic = 'power';
  else if (def.water > 0 && !u.water.has(b.id)) topic = 'water';
  else if (city.population.totals().total > 300 && !city.garbageCollected(b)) topic = 'garbage';
  else if (home && parking && parking.unmet + parking.illegal > 0) topic = 'parking';
  else if (home && (city.traffic.commute.get(b.id) ?? 0) > 15 * 60) topic = 'commute';
  else if (city.landValue.averageOver(b.cells, city.landValue.noise) > 45) topic = 'noise';
  const lines = LINES[topic];
  return lines[b.id % lines.length];
}
