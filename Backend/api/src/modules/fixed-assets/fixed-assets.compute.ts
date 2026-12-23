import type { DepreciationMethod } from '@books/shared';
import { Decimal } from 'decimal.js';

import { addDays, financialYearOf } from '../accounting/accounting.rules.js';

/** Depreciation arithmetic. Pure: no I/O, no clock, decimal.js throughout. */
const DAY = 86_400_000;
const utc = (date: string): number => Date.parse(`${date}T00:00:00Z`);
/** Days from `from` to `to`, both counted. */
export const daysInclusive = (from: string, to: string): number => Math.round((utc(to) - utc(from)) / DAY) + 1;

const min = (a: string, b: string): string => (a < b ? a : b);
const max = (a: string, b: string): string => (a > b ? a : b);
const round = (v: Decimal): Decimal => v.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/** The last day of an asset's useful life. */
export function lifeEnd(putToUse: string, lifeYears: string): string {
  const months = new Decimal(lifeYears).times(12).round().toNumber();
  const [y, m, d] = putToUse.split('-').map(Number) as [number, number, number];
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const same = `${year}-${String(month).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
  return addDays(same, -1);
}

/** The yearly percentage that brings `cost` down to `residual` over the life: 1 - (residual / cost)^(1 / life). */
export function deriveWdvRate(cost: string, residual: string, lifeYears: string): string {
  const ratio = new Decimal(residual).div(cost);
  // A nil residual value has no such rate; Schedule II's 5 % ceiling stands in for it.
  const base = ratio.lte(0) ? new Decimal('0.05') : ratio;
  return new Decimal(1).minus(base.pow(new Decimal(1).div(lifeYears))).times(100).toDecimalPlaces(4).toFixed(4);
}

export interface AssetForDepreciation {
  putToUseDate: string;
  cost: string;
  residualValue: string;
  method: DepreciationMethod;
  lifeYears: string;
  wdvRate: string | null;
  /** All depreciation charged so far, the opening figure included. */
  accumulated: string;
  /** The last day already charged; null = never charged. */
  chargedUpTo: string | null;
  /** Depreciation charged on days before the start of the financial year holding `chargedUpTo + 1`. */
  accumulatedBeforeYear: string;
}

export interface DepreciationResult {
  from: string;
  to: string;
  amount: Decimal;
}

/**
 * The depreciation due from the day after the last charge up to `to`, or null when nothing is due.
 *   SLM: (cost - residual) x days / days in the life; the last period takes exactly what is left.
 *   WDV: value at the start of the financial year x rate x days / days in that year, year by year.
 * Never takes the value below the residual value.
 */
export function depreciationDue(asset: AssetForDepreciation, to: string, fyStartMonth: number): DepreciationResult | null {
  const from = asset.chargedUpTo ? addDays(asset.chargedUpTo, 1) : asset.putToUseDate;
  if (from > to) return null;
  const depreciable = new Decimal(asset.cost).minus(asset.residualValue);
  let left = depreciable.minus(asset.accumulated);
  if (left.lte(0)) return null;

  if (asset.method === 'slm') {
    const end = lifeEnd(asset.putToUseDate, asset.lifeYears);
    if (to >= end) return { from, to, amount: round(left) };
    const amount = round(depreciable.times(daysInclusive(from, to)).div(daysInclusive(asset.putToUseDate, end)));
    return amount.gt(0) ? { from, to, amount: Decimal.min(amount, left) } : null;
  }

  const rate = new Decimal(asset.wdvRate ?? deriveWdvRate(asset.cost, asset.residualValue, asset.lifeYears)).div(100);
  let total = new Decimal(0);
  let yearOpening = new Decimal(asset.cost).minus(asset.accumulatedBeforeYear);
  let cursor = from;
  let charged = new Decimal(asset.accumulated);
  while (cursor <= to && left.gt(0)) {
    const fy = financialYearOf(cursor, fyStartMonth);
    const segmentEnd = min(to, fy.endDate);
    const amount = Decimal.min(left, round(yearOpening.times(rate).times(daysInclusive(max(cursor, fy.startDate), segmentEnd)).div(daysInclusive(fy.startDate, fy.endDate))));
    total = total.plus(amount);
    left = left.minus(amount);
    charged = charged.plus(amount);
    yearOpening = new Decimal(asset.cost).minus(charged);
    cursor = addDays(segmentEnd, 1);
  }
  return total.gt(0) ? { from, to, amount: total } : null;
}

// ------------------------------------------------------------------ income-tax blocks

export interface TaxBlockInput {
  opening: string;
  additions: { putToUseDate: string; cost: string }[];
  saleProceeds: string;
  fyEnd: string;
  rate: string;
}

export interface TaxBlockResult {
  additionsFull: Decimal;
  additionsHalf: Decimal;
  depreciation: Decimal;
  closing: Decimal;
  excess: Decimal;
}

/**
 * One block for one year: opening + additions - sale money. Additions used for less than 180 days get half the rate.
 * Sale money is taken off the full-rate part first. A block that sale money takes to nil earns no depreciation, and
 * anything beyond nil is short-term capital gain.
 */
export function taxBlock(input: TaxBlockInput): TaxBlockResult {
  let additionsFull = new Decimal(0);
  let additionsHalf = new Decimal(0);
  for (const a of input.additions) {
    if (daysInclusive(a.putToUseDate, input.fyEnd) >= 180) additionsFull = additionsFull.plus(a.cost);
    else additionsHalf = additionsHalf.plus(a.cost);
  }
  const value = new Decimal(input.opening).plus(additionsFull).plus(additionsHalf).minus(input.saleProceeds);
  if (value.lte(0)) return { additionsFull, additionsHalf, depreciation: new Decimal(0), closing: new Decimal(0), excess: value.abs() };
  const full = new Decimal(input.opening).plus(additionsFull).minus(input.saleProceeds);
  const fullBase = Decimal.max(full, 0);
  const halfBase = value.minus(fullBase);
  const rate = new Decimal(input.rate).div(100);
  const depreciation = round(fullBase.times(rate).plus(halfBase.times(rate).div(2)));
  return { additionsFull, additionsHalf, depreciation, closing: value.minus(depreciation), excess: new Decimal(0) };
}
