import type { ServiceKind } from '../data/buildings';
import { tr } from '../../i18n';

/** Services whose budget the mayor sets (education also funds higher education). */
export const FUNDED: { kind: ServiceKind; name: string }[] = [
  { kind: 'police', name: tr('Polis') },
  { kind: 'fire', name: tr('İtfaiye') },
  { kind: 'health', name: tr('Sağlık') },
  { kind: 'education', name: tr('Eğitim') },
  { kind: 'garbage', name: tr('Çöp toplama') },
];
export const FUNDING_MIN = 50;
export const FUNDING_MAX = 150;

export interface DecreeDef {
  id: string;
  name: string;
  description: string;
  /** Approval while it lasts (points). */
  approval: number;
  /** Cost per resident (₺), paid when issued. */
  costPerPerson: number;
  /** Residential tax cut while it lasts (points). */
  taxCut: number;
  /** Days it lasts, and before it can be issued again. */
  days: number;
  cooldown: number;
}

export const DECREES: DecreeDef[] = [
  { id: 'imece', name: tr('İmece'), description: tr('Komşular sokakları birlikte temizler, parkları boyar: bir gün boyunca onay +4. Ücretsiz.'), approval: 4, costPerPerson: 0, taxCut: 0, days: 1, cooldown: 7 },
  { id: 'festival', name: tr('Şehir şenliği'), description: tr('Meydanda müzik, yemek ve havai fişek: bir gün boyunca onay +8. Kişi başı ₺2.'), approval: 8, costPerPerson: 2, taxCut: 0, days: 1, cooldown: 10 },
  { id: 'taxHoliday', name: tr('Vergi tatili'), description: tr('Bir gün konut vergisi 4 puan düşük; onay +6. Bir günlük vergi geliri azalır.'), approval: 6, costPerPerson: 0, taxCut: 4, days: 1, cooldown: 14 },
];

export interface DecreeView {
  id: string;
  name: string;
  description: string;
  cost: number;
  /** Days it still lasts (0: not in force). */
  activeDays: number;
  /** Days before it can be issued again (0: ready). */
  readyIn: number;
}

export interface DecreeSave {
  until: Record<string, number>;
  ready: Record<string, number>;
  funding: Record<string, number>;
}

/**
 * The mayor's decrees and the service budgets. A decree lasts a day or so,
 * lifts approval while it does (some cost money or tax income) and can't be
 * issued again until its cooldown is over. Each service's budget runs from
 * 50 % to 150 %: it scales the service's capacity and its buildings' upkeep,
 * and voters notice cuts (and, less, generosity).
 */
export class Decrees {
  /** Game day each decree is in force until. */
  private readonly until = new Map<string, number>();
  /** Game day each decree can be issued again. */
  private readonly ready = new Map<string, number>();
  /** Budget per service (%). */
  readonly funding = new Map<ServiceKind, number>(FUNDED.map((f) => [f.kind, 100]));

  /** Issues a decree on day `day` (fractional game days). Returns an error, or null. */
  issue(id: string, day: number, population: number, pay: (amount: number) => boolean): string | null {
    const d = DECREES.find((x) => x.id === id);
    if (!d) return tr('Böyle bir ferman yok');
    if ((this.ready.get(id) ?? 0) > day) return tr`${d.name} ${Math.ceil((this.ready.get(id) ?? 0) - day)} gün sonra yeniden çıkarılabilir`;
    const cost = Math.round(d.costPerPerson * population);
    if (cost > 0 && !pay(cost)) return tr('Yetersiz bütçe');
    this.until.set(id, day + d.days);
    this.ready.set(id, day + d.cooldown);
    return null;
  }

  /** Approval decrees in force add on `day`. */
  approvalBonus(day: number): number {
    return DECREES.reduce((s, d) => s + ((this.until.get(d.id) ?? 0) > day ? d.approval : 0), 0);
  }

  /** Residential tax points cut on `day`. */
  taxCut(day: number): number {
    return DECREES.reduce((s, d) => s + ((this.until.get(d.id) ?? 0) > day ? d.taxCut : 0), 0);
  }

  setFunding(kind: ServiceKind, percent: number): void {
    if (!this.funding.has(kind)) return;
    this.funding.set(kind, Math.max(FUNDING_MIN, Math.min(FUNDING_MAX, Math.round(percent / 5) * 5)));
  }

  /** Budget share (1 = 100 %) of a service kind; higher education is funded with education. */
  share(kind: ServiceKind): number {
    return (this.funding.get(kind === 'highEducation' ? 'education' : kind) ?? 100) / 100;
  }

  /** Approval from the service budgets: cuts hurt, generosity helps a little. */
  fundingApproval(): number {
    let v = 0;
    for (const p of this.funding.values()) v += p < 100 ? (p - 100) * 0.08 : (p - 100) * 0.03;
    return Math.max(-15, Math.min(6, v));
  }

  view(day: number, population: number): DecreeView[] {
    return DECREES.map((d) => ({
      id: d.id,
      name: d.name,
      description: d.description,
      cost: Math.round(d.costPerPerson * population),
      activeDays: Math.max(0, (this.until.get(d.id) ?? 0) - day),
      readyIn: Math.max(0, (this.ready.get(d.id) ?? 0) - day),
    }));
  }

  serialize(): DecreeSave {
    return { until: Object.fromEntries(this.until), ready: Object.fromEntries(this.ready), funding: Object.fromEntries(this.funding) };
  }

  restore(s: DecreeSave | undefined): void {
    this.until.clear();
    this.ready.clear();
    for (const f of FUNDED) this.funding.set(f.kind, 100);
    if (!s) return;
    for (const [k, v] of Object.entries(s.until ?? {})) this.until.set(k, v);
    for (const [k, v] of Object.entries(s.ready ?? {})) this.ready.set(k, v);
    for (const [k, v] of Object.entries(s.funding ?? {})) this.setFunding(k as ServiceKind, v);
  }
}
