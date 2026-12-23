import { Decimal } from 'decimal.js';

/**
 * T-4901 (M13) - tax deducted (TDS) and collected (TCS) at source, Income-tax Act, 2025. Pure rules: decimal strings and
 * ISO dates in and out, no clock, no I/O. Rates and limits are data (`tds_sections`); only their mechanics live here.
 */

export const TDS_KINDS = ['tds', 'tcs'] as const;
export type TdsKind = (typeof TDS_KINDS)[number];

export const TDS_QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'] as const;
export type TdsQuarter = (typeof TDS_QUARTERS)[number];

/**
 * How a limit is applied within one tax year, per party:
 *   none                 tax from the first rupee
 *   aggregate            once the year's total passes the limit, tax on every rupee of the year
 *   single_or_aggregate  one amount above the single limit is taxed on its own; past the yearly limit everything is
 *   monthly              a month whose total passes the limit is taxed in full
 *   excess               only the part of the yearly total above the limit is taxed
 *   per_transaction      only a single amount above the limit is taxed (in full)
 */
export const TDS_THRESHOLD_MODES = ['none', 'aggregate', 'single_or_aggregate', 'monthly', 'excess', 'per_transaction'] as const;
export type TdsThresholdMode = (typeof TDS_THRESHOLD_MODES)[number];

/** The first day of the Income-tax Act, 2025. Earlier payments follow the 1961 Act and its old forms. */
export const TDS_FIRST_DATE = '2026-04-01';
export const TDS_FIRST_TAX_YEAR = 2026;

const ZERO = new Decimal(0);
const pad = (n: number): string => String(n).padStart(2, '0');

/** The tax year (named by its first calendar year, always April to March) a date falls in. */
export function tdsTaxYearOf(date: string): number {
  const year = Number(date.slice(0, 4));
  return Number(date.slice(5, 7)) >= 4 ? year : year - 1;
}

export function tdsQuarterOf(date: string): TdsQuarter {
  const month = Number(date.slice(5, 7));
  return month <= 3 ? 'Q4' : month <= 6 ? 'Q1' : month <= 9 ? 'Q2' : 'Q3';
}

export const tdsTaxYearLabel = (taxYear: number): string => `${taxYear}-${pad((taxYear + 1) % 100)}`;

export function tdsYearRange(taxYear: number): { from: string; to: string } {
  return { from: `${taxYear}-04-01`, to: `${taxYear + 1}-03-31` };
}

export function tdsQuarterRange(taxYear: number, quarter: TdsQuarter): { from: string; to: string; months: string[] } {
  switch (quarter) {
    case 'Q1':
      return { from: `${taxYear}-04-01`, to: `${taxYear}-06-30`, months: [`${taxYear}-04`, `${taxYear}-05`, `${taxYear}-06`] };
    case 'Q2':
      return { from: `${taxYear}-07-01`, to: `${taxYear}-09-30`, months: [`${taxYear}-07`, `${taxYear}-08`, `${taxYear}-09`] };
    case 'Q3':
      return { from: `${taxYear}-10-01`, to: `${taxYear}-12-31`, months: [`${taxYear}-10`, `${taxYear}-11`, `${taxYear}-12`] };
    case 'Q4':
      return { from: `${taxYear + 1}-01-01`, to: `${taxYear + 1}-03-31`, months: [`${taxYear + 1}-01`, `${taxYear + 1}-02`, `${taxYear + 1}-03`] };
  }
}

/** Rule 219(4), Income-tax Rules, 2026: when the quarterly statement (Form 140 for TDS, Form 143 for TCS) is due. */
export function tdsReturnDueDate(taxYear: number, quarter: TdsQuarter): string {
  return { Q1: `${taxYear}-07-31`, Q2: `${taxYear}-10-31`, Q3: `${taxYear + 1}-01-31`, Q4: `${taxYear + 1}-05-31` }[quarter];
}

export const TDS_FORM: Record<TdsKind, string> = { tds: '140', tcs: '143' };

/** Rule 218(2): the 7th of the next month; 30 April for March. `month` is `YYYY-MM`. */
export function tdsDepositDueDate(month: string): string {
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  if (m === 3) return `${year}-04-30`;
  return m === 12 ? `${year + 1}-01-07` : `${year}-${pad(m + 1)}-07`;
}

/**
 * Section 398(3): 1.5% for every month or part of a month from the deduction to the deposit, only when the deposit is
 * late. Months are calendar months touched, the way the department counts them.
 */
export function tdsLateInterest(tax: string, deductedOn: string, depositedOn: string): string {
  if (depositedOn <= tdsDepositDueDate(deductedOn.slice(0, 7))) return '0.00';
  const months =
    (Number(depositedOn.slice(0, 4)) - Number(deductedOn.slice(0, 4))) * 12 + Number(depositedOn.slice(5, 7)) - Number(deductedOn.slice(5, 7)) + 1;
  return new Decimal(tax).times('0.015').times(months).toFixed(2, Decimal.ROUND_HALF_UP);
}

/** The fourth letter of a PAN says who holds it: P is an individual, H a Hindu undivided family. */
export function tdsPayeeClassOf(pan: string | null): 'individual_huf' | 'other' | null {
  if (!pan || !/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) return null;
  return pan[3] === 'P' || pan[3] === 'H' ? 'individual_huf' : 'other';
}

/** Section 397(2)(b): the rate when the party has given no PAN. */
export function tdsNoPanRate(kind: TdsKind, rate: string, noPanFloor: string): string {
  const normal = new Decimal(rate);
  const floor = new Decimal(noPanFloor);
  if (kind === 'tds') return Decimal.max(normal, floor).toFixed(4);
  return Decimal.min(20, Decimal.max(normal.times(2), floor)).toFixed(4);
}

/** Tax in whole rupees, half up. */
export function tdsTaxOn(base: string, rate: string): string {
  return new Decimal(base).times(rate).div(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(2);
}

export interface TdsLimitRule {
  thresholdMode: TdsThresholdMode;
  thresholdSingle: string | null;
  thresholdAggregate: string | null;
}

export interface TdsLimitDocument {
  key: string;
  date: string;
  amount: string;
}

export interface TdsLimitResult {
  /** The part of this amount that tax applies to; 0.00 while under the limit. */
  taxable: string;
  /** The day tax became due on it: the document's own date, or the later date the yearly or monthly limit was passed. */
  liableOn: string | null;
}

/** Applies one section's limit to one party's amounts of ONE tax year. Order does not matter; ties break by key. */
export function applyTdsLimit(rule: TdsLimitRule, documents: readonly TdsLimitDocument[]): Map<string, TdsLimitResult> {
  const sorted = [...documents].sort((a, b) => (a.date === b.date ? (a.key < b.key ? -1 : 1) : a.date < b.date ? -1 : 1));
  const out = new Map<string, TdsLimitResult>();
  const single = new Decimal(rule.thresholdSingle ?? 0);
  const aggregate = new Decimal(rule.thresholdAggregate ?? 0);
  const full = (d: TdsLimitDocument, on = d.date): void => void out.set(d.key, { taxable: new Decimal(d.amount).toFixed(2), liableOn: on > d.date ? on : d.date });
  const nothing = (d: TdsLimitDocument): void => void out.set(d.key, { taxable: '0.00', liableOn: null });

  /** The date the running total first passes the limit, or null. */
  const crossing = (docs: readonly TdsLimitDocument[], limit: Decimal): string | null => {
    let sum = ZERO;
    for (const d of docs) {
      sum = sum.plus(d.amount);
      if (sum.gt(limit)) return d.date;
    }
    return null;
  };

  switch (rule.thresholdMode) {
    case 'none':
      sorted.forEach((d) => full(d));
      break;
    case 'per_transaction':
      sorted.forEach((d) => (new Decimal(d.amount).gt(single) ? full(d) : nothing(d)));
      break;
    case 'aggregate':
    case 'single_or_aggregate': {
      const on = crossing(sorted, aggregate);
      for (const d of sorted) {
        // An amount above the single limit was taxable on its own day, whatever happened to the yearly total later.
        if (rule.thresholdMode === 'single_or_aggregate' && new Decimal(d.amount).gt(single)) full(d);
        else if (on) full(d, on);
        else nothing(d);
      }
      break;
    }
    case 'monthly': {
      const months = new Map<string, TdsLimitDocument[]>();
      for (const d of sorted) months.set(d.date.slice(0, 7), [...(months.get(d.date.slice(0, 7)) ?? []), d]);
      for (const docs of months.values()) {
        const on = crossing(docs, aggregate);
        docs.forEach((d) => (on ? full(d, on) : nothing(d)));
      }
      break;
    }
    case 'excess': {
      let before = ZERO;
      for (const d of sorted) {
        const after = before.plus(d.amount);
        const part = Decimal.max(ZERO, after.minus(Decimal.max(before, aggregate)));
        if (part.gt(0)) out.set(d.key, { taxable: part.toFixed(2), liableOn: d.date });
        else nothing(d);
        before = after;
      }
      break;
    }
  }
  return out;
}
