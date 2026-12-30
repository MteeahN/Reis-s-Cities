import { tr } from '../../i18n';

/** What a place is called by its population (shown next to the city name). */
export const SETTLEMENT_TIERS: { min: number; name: string }[] = [
  { min: 0, name: tr('Köy') },
  { min: 500, name: tr('Belde') },
  { min: 2000, name: tr('Kasaba') },
  { min: 10000, name: tr('Şehir') },
  { min: 50000, name: tr('Büyükşehir') },
  { min: 200000, name: tr('Metropol') },
];

export function settlementOf(population: number): { name: string; next: { min: number; name: string } | null } {
  let i = 0;
  while (i + 1 < SETTLEMENT_TIERS.length && population >= SETTLEMENT_TIERS[i + 1].min) i++;
  return { name: SETTLEMENT_TIERS[i].name, next: SETTLEMENT_TIERS[i + 1] ?? null };
}
