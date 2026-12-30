import { tr } from '../../i18n';

/** Approval the mayor starts with (%). */
export const APPROVAL_START = 60;
/** Below this the council starts counting days… */
export const DISMISS_BELOW = 20;
/** …and after this many days in a row it removes the mayor. */
export const DISMISS_DAYS = 30;
/** Below this the advisors warn. */
export const WARN_BELOW = 30;

export interface ApprovalFactor {
  label: string;
  value: number;
}

/** What the city looks like to its voters today. */
export interface ApprovalInput {
  population: number;
  /** 0..100 */
  happiness: number;
  /** 0..1 */
  unemploymentRate: number;
  /** Share of homes without electricity, water or sewage (0..1). */
  homesWithoutUtilities: number;
  /** Share of homes whose garbage is not collected (0..1). */
  homesWithoutGarbage: number;
  /** Residential tax points above neutral (negative below). */
  taxPressure: number;
  inDebt: boolean;
  /** Flow-weighted volume / capacity of the roads. */
  congestion: number;
  /** Creative mode: no one is removed from office. */
  sandbox: boolean;
  /** Approval from decrees in force (points). */
  decrees?: number;
  /** Approval from the service budgets (points). */
  funding?: number;
}

export interface ApprovalView {
  value: number;
  target: number;
  factors: ApprovalFactor[];
  /** Days in a row below DISMISS_BELOW. */
  lowDays: number;
  /** Days left before removal, when it is coming (else null). */
  daysLeft: number | null;
  dismissed: boolean;
}

export interface ApprovalSave {
  value: number;
  lowDays: number;
  dismissed: boolean;
}

/**
 * The mayor's approval. Each day a target is worked out from what voters
 * see — jobs, homes with power and water, garbage collected, taxes, debt,
 * traffic, how happy they are — and approval moves part of the way to it,
 * so it rises and falls over days, not at once. In a small town the
 * complaints weigh less (people commute elsewhere for now). Kept below
 * DISMISS_BELOW for DISMISS_DAYS days, the mayor is removed (not in
 * creative mode).
 */
export class Approval {
  value = APPROVAL_START;
  target = APPROVAL_START;
  factors: ApprovalFactor[] = [];
  lowDays = 0;
  dismissed = false;

  /** One step of `days` game days. Returns true the moment the mayor is removed. */
  update(s: ApprovalInput, days: number): boolean {
    const maturity = Math.min(1, s.population / 300);
    const f: ApprovalFactor[] = [
      { label: tr('Başlangıç: halk başkandan daha fazlasını bekler'), value: APPROVAL_START },
      { label: tr('Halkın mutluluğu'), value: s.population > 0 ? (s.happiness - 55) * 0.5 : 0 },
      { label: tr`İşsizlik: %${Math.round(s.unemploymentRate * 100)}`, value: -Math.min(45, Math.max(0, s.unemploymentRate - 0.06) * 120) * maturity },
      { label: tr('Elektriği, suyu ya da kanalizasyonu olmayan evler'), value: -Math.min(35, s.homesWithoutUtilities * 60) * maturity },
      { label: tr('Çöpü toplanmayan evler'), value: -Math.min(15, s.homesWithoutGarbage * 20) * maturity },
      { label: tr('Vergiler'), value: Math.max(-20, Math.min(8, -s.taxPressure * 2.5)) },
      { label: tr('Belediye borcu'), value: s.inDebt ? -10 : 0 },
      { label: tr('Trafik sıkışıklığı'), value: -Math.min(12, Math.max(0, s.congestion - 0.6) * 25) * maturity },
      { label: tr('Hizmet bütçeleri'), value: s.funding ?? 0 },
      { label: tr('Fermanlar'), value: s.decrees ?? 0 },
    ].map((x) => ({ label: x.label, value: Math.round(x.value * 10) / 10 }));
    this.factors = f.filter((x, i) => i === 0 || Math.abs(x.value) >= 0.5);
    this.target = Math.max(0, Math.min(100, f.reduce((sum, x) => sum + x.value, 0)));
    this.value += (this.target - this.value) * (1 - Math.exp(-days * 0.35));
    if (s.sandbox || this.dismissed || s.population < 50) {
      this.lowDays = 0;
      return false;
    }
    this.lowDays = this.value < DISMISS_BELOW ? this.lowDays + days : Math.max(0, this.lowDays - days);
    if (this.lowDays >= DISMISS_DAYS) {
      this.dismissed = true;
      return true;
    }
    return false;
  }

  view(): ApprovalView {
    return {
      value: this.value,
      target: this.target,
      factors: this.factors.map((x) => ({ ...x })),
      lowDays: this.lowDays,
      daysLeft: this.lowDays > 0 && !this.dismissed ? Math.max(0, Math.ceil(DISMISS_DAYS - this.lowDays)) : null,
      dismissed: this.dismissed,
    };
  }

  serialize(): ApprovalSave {
    return { value: Math.round(this.value * 100) / 100, lowDays: Math.round(this.lowDays * 100) / 100, dismissed: this.dismissed };
  }

  restore(s: ApprovalSave | undefined): void {
    this.value = s?.value ?? APPROVAL_START;
    this.lowDays = s?.lowDays ?? 0;
    this.dismissed = s?.dismissed ?? false;
  }
}
