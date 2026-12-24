import type { LoanInstalment } from '@books/shared';
import { Decimal } from 'decimal.js';

import { addMonths } from '../../common/dates.js';

/** Loan arithmetic on the monthly reducing balance. Pure: no I/O, no clock, decimal.js throughout. */
const HUNDRED = 100;
const MONTHS = 12;
/** A schedule never runs past 50 years, whatever was typed. */
const LONGEST = 600;

const monthlyRate = (annualRate: Decimal.Value): Decimal => new Decimal(annualRate).div(MONTHS * HUNDRED);

export const monthInterest = (outstanding: Decimal.Value, annualRate: Decimal.Value): Decimal =>
  monthlyRate(annualRate).times(outstanding).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/** The equal monthly instalment, rounded up to the rupee so the last one is the smaller one. */
export function emiFor(principal: Decimal.Value, annualRate: Decimal.Value, months: number): Decimal {
  const r = monthlyRate(annualRate);
  if (r.isZero()) return new Decimal(principal).div(months).ceil();
  const growth = r.plus(1).pow(months);
  return new Decimal(principal).times(r).times(growth).div(growth.minus(1)).ceil();
}

/** Whether an instalment pays off anything at all; otherwise the loan would never end. */
export const emiCoversInterest = (emi: Decimal.Value, outstanding: Decimal.Value, annualRate: Decimal.Value): boolean => new Decimal(emi).gt(monthInterest(outstanding, annualRate));

/** What applied before a change of rate. */
export interface EarlierTerms {
  effectiveOn: string;
  rate: Decimal.Value;
  emi: Decimal.Value;
}

export interface ScheduleInput {
  outstanding: Decimal.Value;
  annualRate: Decimal.Value;
  emi: Decimal.Value;
  firstDueDate: string;
  /** Instalments already paid; the next one is number `paid + 1`. */
  paid: number;
  /** Changes of rate, oldest first: an instalment due before one keeps the terms that applied until then. */
  changes?: EarlierTerms[];
}

/** Every instalment still to come. Due dates count from the first one, so a 31st stays a month end. */
export function schedule({ outstanding, annualRate, emi, firstDueDate, paid, changes = [] }: ScheduleInput): LoanInstalment[] {
  const rows: LoanInstalment[] = [];
  let open = new Decimal(outstanding);
  for (let number = paid + 1; open.gt(0) && rows.length < LONGEST; number += 1) {
    const dueDate = addMonths(firstDueDate, number - 1);
    const terms = changes.filter((c) => c.effectiveOn > dueDate).sort((a, b) => a.effectiveOn.localeCompare(b.effectiveOn))[0] ?? { rate: annualRate, emi };
    const interest = monthInterest(open, terms.rate);
    const principal = Decimal.min(open, new Decimal(terms.emi).minus(interest));
    if (principal.lte(0)) break;
    const close = open.minus(principal);
    rows.push({
      number,
      dueDate,
      opening: open.toFixed(2),
      interest: interest.toFixed(2),
      principal: principal.toFixed(2),
      amount: principal.plus(interest).toFixed(2),
      closing: close.toFixed(2),
    });
    open = close;
  }
  return rows;
}
