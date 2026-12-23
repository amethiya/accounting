import type { PayrollRates, PayrollWageRule } from '@books/shared';
import { Decimal } from 'decimal.js';

/** Payslip arithmetic. Pure: no I/O, no clock, decimal.js throughout. Every amount is a whole rupee. */
export interface PayParts {
  basic: string;
  hra: string;
  conveyance: string;
  special: string;
}
export interface PayRow extends PayParts {
  effectiveFrom: string;
}
const PARTS = ['basic', 'hra', 'conveyance', 'special'] as const;
const rupee = (v: Decimal.Value): Decimal => new Decimal(v).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
const percent = (v: Decimal.Value, rate: Decimal.Value): Decimal => new Decimal(v).times(rate).div(100);
const total = (p: PayParts): Decimal => PARTS.reduce((s, k) => s.plus(p[k]), new Decimal(0));

const DAY = 86_400_000;
const time = (day: string): number => Date.parse(`${day}T00:00:00Z`);
/** Days from `from` to `to`, both counted. */
export const daysBetween = (from: string, to: string): number => Math.max(0, Math.round((time(to) - time(from)) / DAY) + 1);
export function monthBounds(month: string): { start: string; end: string; days: number } {
  const start = `${month.slice(0, 7)}-01`;
  const d = new Date(`${start}T00:00:00Z`);
  const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
  return { start, end, days: Number(end.slice(8)) };
}
/** ESI cover runs April to September and October to March: once in, a person stays in to the end of the half year. */
export function esiPeriodStart(month: string): string {
  const [y, m] = [Number(month.slice(0, 4)), Number(month.slice(5, 7))];
  if (m >= 4 && m <= 9) return `${y}-04-01`;
  return `${m >= 10 ? y : y - 1}-10-01`;
}

/** For dated rows, how many of the month's days between `from` and `to` each one is in force. */
function inForce<T extends { effectiveFrom: string }>(rows: T[], from: string, to: string): { row: T; days: number }[] {
  const sorted = [...rows].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  return sorted
    .map((row, i) => {
      const next = sorted[i + 1]?.effectiveFrom;
      const start = row.effectiveFrom > from ? row.effectiveFrom : from;
      const lastDay = next && next <= to ? new Date(time(next) - DAY).toISOString().slice(0, 10) : to;
      return { row, days: start > lastDay ? 0 : daysBetween(start, lastDay) };
    })
    .filter((x) => x.days > 0);
}

export function pfWage(p: PayParts, rule: PayrollWageRule): Decimal {
  if (rule === 'basic_only') return new Decimal(p.basic);
  const leftOut = new Decimal(p.hra).plus(p.conveyance);
  return new Decimal(p.basic).plus(p.special).plus(Decimal.max(0, leftOut.minus(total(p).div(2))));
}
export const esiWage = (p: PayParts, rule: PayrollWageRule): Decimal => (rule === 'basic_only' ? total(p).minus(p.conveyance) : pfWage(p, rule));

export interface SlipInput {
  month: string;
  joinedOn: string;
  leftOn: string | null;
  pay: PayRow[];
  rates: PayrollRates[];
  wageRule: PayrollWageRule;
  pfOn: boolean;
  pfFullPay: boolean;
  pensionOn: boolean;
  esiOn: boolean;
  /** Already contributed to ESI earlier in this half year. */
  esiCovered: boolean;
  unpaidDays: string;
  extraPay: string;
  professionalTax: string;
  incomeTax: string;
  otherDeduction: string;
}

/** Null when the person was not employed, or had no pay set, in the month. */
export function payslip(i: SlipInput) {
  const month = monthBounds(i.month);
  const from = i.joinedOn > month.start ? i.joinedOn : month.start;
  const to = i.leftOn && i.leftOn < month.end ? i.leftOn : month.end;
  if (from > to) return null;
  const parts = inForce(i.pay, from, to);
  const latest = parts[parts.length - 1]?.row;
  if (!latest) return null;
  const employedDays = daysBetween(from, to);
  const share = Decimal.max(0, new Decimal(employedDays).minus(i.unpaidDays)).div(employedDays);
  const earned = Object.fromEntries(
    PARTS.map((k) => [k, rupee(parts.reduce((s, { row, days }) => s.plus(new Decimal(row[k]).times(days).div(month.days)), new Decimal(0)).times(share)).toFixed(2)]),
  ) as unknown as PayParts;

  const limits = inForce(i.rates, month.start, month.end);
  const law = limits[limits.length - 1]!.row;
  // A month in which the limit changes uses each limit for its own days.
  const ceiling = limits.reduce((s, { row, days }) => s.plus(new Decimal(row.pfCeiling).times(days).div(month.days)), new Decimal(0));

  const zero = new Decimal(0);
  const wage = i.pfOn ? pfWage(earned, i.wageRule) : zero;
  const capped = Decimal.min(wage, ceiling);
  const pfWages = rupee(i.pfFullPay ? wage : capped);
  const pfEmployee = rupee(percent(pfWages, law.pfEmployeeRate));
  const pension = i.pensionOn ? rupee(percent(capped, law.pensionRate)) : zero;
  const pfEmployer = rupee(percent(pfWages, law.pfEmployerRate)).minus(pension);
  const pfInsurance = rupee(percent(capped, law.pfInsuranceRate));

  const inEsi = i.esiOn && (i.esiCovered || esiWage(latest, i.wageRule).lte(law.esiCeiling));
  const esiWages = inEsi ? esiWage(earned, i.wageRule) : zero;
  const paidDays = new Decimal(employedDays).minus(i.unpaidDays);
  const lowPaid = paidDays.gt(0) && esiWages.div(paidDays).lte(law.esiExemptDailyWage);
  const esiEmployee = lowPaid ? zero : percent(esiWages, law.esiEmployeeRate).ceil();
  const esiEmployer = percent(esiWages, law.esiEmployerRate).ceil();

  const gross = total(earned).plus(i.extraPay);
  const deductions = pfEmployee.plus(esiEmployee).plus(i.professionalTax).plus(i.incomeTax).plus(i.otherDeduction);
  const f = (v: Decimal) => v.toFixed(2);
  return {
    ...earned,
    employedDays,
    gross: f(gross),
    pfWages: f(pfWages),
    pfEmployee: f(pfEmployee),
    pension: f(pension),
    pfEmployer: f(pfEmployer),
    pfInsurance: f(pfInsurance),
    esiWages: f(esiWages),
    esiEmployee: f(esiEmployee),
    esiEmployer: f(esiEmployer),
    net: f(gross.minus(deductions)),
  };
}

/** The PF office's running charge, worked out once for the whole month's payroll. */
export function pfAdminCharge(pfWages: Decimal.Value, rate: Decimal.Value, minimum: Decimal.Value): Decimal {
  const wages = new Decimal(pfWages);
  return wages.isZero() ? wages : Decimal.max(rupee(percent(wages, rate)), minimum);
}
