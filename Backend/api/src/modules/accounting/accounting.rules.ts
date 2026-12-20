import { VOUCHER_MAX_LINES, VOUCHER_MIN_LINES } from '@books/shared';
import { Decimal } from 'decimal.js';

import type { VoucherInput, VoucherLineInput, VoucherType } from './accounting.types.js';
import { AppError } from '../../common/errors.js';
import type { PostingLedger } from '../masters/masters.service.js';

/**
 * Pure accounting rules (T-0801): no database, no clock, no I/O. Money is
 * `decimal.js` only (HANDOFF §9.7).
 */

const MONEY = /^\d{1,16}(\.\d{1,2})?$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Types a person may enter by hand. The rest come only from a source module (D10). */
const MANUAL_TYPES: ReadonlySet<VoucherType> = new Set<VoucherType>(['journal', 'payment', 'receipt', 'contra']);

export function isManualType(type: VoucherType): boolean {
  return MANUAL_TYPES.has(type);
}

// ------------------------------------------------------------------- dates

export function isValidIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDays(date: string, days: number): string {
  const m = ISO_DATE.exec(date)!;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  d.setUTCDate(d.getUTCDate() + days);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export interface FyBounds {
  startDate: string;
  endDate: string;
  label: string;
  token: string;
}

/**
 * D6: the financial year containing `date`, from the company's FY start month.
 * Start = the latest 1st of that month on or before the date; end = start +
 * 1 year - 1 day. A calendar-year FY (start month 1) is labelled with the
 * single year (`2026`, token `26`) rather than `2026-26`.
 */
export function financialYearOf(date: string, startMonth: number): FyBounds {
  const m = ISO_DATE.exec(date)!;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const startYear = month >= startMonth ? year : year - 1;
  const startDate = `${startYear}-${pad2(startMonth)}-01`;
  const endYear = startMonth === 1 ? startYear : startYear + 1;
  const endMonth = startMonth === 1 ? 12 : startMonth - 1;
  const endDate = `${endYear}-${pad2(endMonth)}-${pad2(lastDayOfMonth(endYear, endMonth))}`;
  const yy = (y: number): string => pad2(y % 100);
  const same = startYear === endYear;
  return {
    startDate,
    endDate,
    label: same ? String(startYear) : `${startYear}-${yy(endYear)}`,
    token: same ? yy(startYear) : `${yy(startYear)}-${yy(endYear)}`,
  };
}

/** D17: the latest date a voucher may carry: the end of the FY after the one containing today. */
export function maxVoucherDate(today: string, startMonth: number): string {
  const current = financialYearOf(today, startMonth);
  return financialYearOf(addDays(current.endDate, 1), startMonth).endDate;
}

// ------------------------------------------------------------------ shape

type FieldIssues = Record<string, { code: 'MONEY_FORMAT_INVALID' | 'DATE_INVALID' | 'LINE_ONE_SIDE' | 'NOT_FOUND' | 'INACTIVE' | 'TOO_LONG' }[]>;

function validationFailed(fieldIssues: FieldIssues): AppError {
  return new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues });
}

export interface NormalisedLine {
  ledgerId: string;
  debit: Decimal;
  credit: Decimal;
  narration: string | null;
  projectId: string | null;
  costCentreId: string | null;
}

export interface Totals {
  debit: Decimal;
  credit: Decimal;
}

/** Line count, field formats and the one-side rule. Throws typed errors; returns the normalised lines. */
export function normaliseLines(lines: VoucherLineInput[]): NormalisedLine[] {
  if (lines.length < VOUCHER_MIN_LINES) throw new AppError('ACCOUNTING_LINES_TOO_FEW', { min: VOUCHER_MIN_LINES });
  if (lines.length > VOUCHER_MAX_LINES) throw new AppError('ACCOUNTING_LINES_TOO_MANY', { max: VOUCHER_MAX_LINES });

  const issues: FieldIssues = {};
  const sideIssues: FieldIssues = {};
  const out: NormalisedLine[] = [];
  lines.forEach((line, i) => {
    const debitOk = MONEY.test(line.debit);
    const creditOk = MONEY.test(line.credit);
    if (!debitOk) issues[`lines.${i}.debit`] = [{ code: 'MONEY_FORMAT_INVALID' }];
    if (!creditOk) issues[`lines.${i}.credit`] = [{ code: 'MONEY_FORMAT_INVALID' }];
    if (line.narration != null && line.narration.length > 500) issues[`lines.${i}.narration`] = [{ code: 'TOO_LONG' }];
    if (!debitOk || !creditOk) return;
    const debit = new Decimal(line.debit);
    const credit = new Decimal(line.credit);
    if (debit.gt(0) === credit.gt(0)) {
      sideIssues[`lines.${i}.debit`] = [{ code: 'LINE_ONE_SIDE' }];
      sideIssues[`lines.${i}.credit`] = [{ code: 'LINE_ONE_SIDE' }];
    }
    out.push({
      ledgerId: line.ledgerId,
      debit,
      credit,
      narration: line.narration ?? null,
      projectId: line.projectId ?? null,
      costCentreId: line.costCentreId ?? null,
    });
  });
  if (Object.keys(issues).length > 0) throw validationFailed(issues);
  if (Object.keys(sideIssues).length > 0) throw new AppError('ACCOUNTING_LINE_SIDE_INVALID', undefined, { fieldIssues: sideIssues });
  return out;
}

export function totalsOf(lines: NormalisedLine[]): Totals {
  let debit = new Decimal(0);
  let credit = new Decimal(0);
  for (const line of lines) {
    debit = debit.plus(line.debit);
    credit = credit.plus(line.credit);
  }
  return { debit, credit };
}

/** HANDOFF §9.1 in the service (the deferred DB trigger is the second line). */
export function assertBalanced(totals: Totals): void {
  if (!totals.debit.equals(totals.credit) || totals.debit.lte(0)) {
    throw new AppError('ACCOUNTING_UNBALANCED', { totalDebit: totals.debit.toFixed(2), totalCredit: totals.credit.toFixed(2) });
  }
}

export function assertHeaderShape(input: Pick<VoucherInput, 'date' | 'referenceDate' | 'narration' | 'reference'>): void {
  const issues: FieldIssues = {};
  if (!isValidIsoDate(input.date)) issues.date = [{ code: 'DATE_INVALID' }];
  if (input.referenceDate != null && !isValidIsoDate(input.referenceDate)) issues.referenceDate = [{ code: 'DATE_INVALID' }];
  if (input.narration != null && input.narration.length > 1000) issues.narration = [{ code: 'TOO_LONG' }];
  if (input.reference != null && input.reference.length > 100) issues.reference = [{ code: 'TOO_LONG' }];
  if (Object.keys(issues).length > 0) throw validationFailed(issues);
}

// ----------------------------------------------------------------- ledgers

/** Every ledger exists in this company and is active (with its group). */
export function assertPostableLedgers(lines: NormalisedLine[], ledgers: Map<string, PostingLedger>): void {
  const missing: FieldIssues = {};
  const inactive: FieldIssues = {};
  lines.forEach((line, i) => {
    const ledger = ledgers.get(line.ledgerId);
    if (!ledger) missing[`lines.${i}.ledgerId`] = [{ code: 'NOT_FOUND' }];
    else if (ledger.status !== 'active' || ledger.groupStatus !== 'active') inactive[`lines.${i}.ledgerId`] = [{ code: 'INACTIVE' }];
  });
  if (Object.keys(missing).length > 0) throw new AppError('ACCOUNTING_LEDGER_NOT_FOUND', undefined, { fieldIssues: missing });
  if (Object.keys(inactive).length > 0) throw new AppError('ACCOUNTING_LEDGER_INACTIVE', undefined, { fieldIssues: inactive });
}

// -------------------------------------------------------------- type rules

/**
 * D10: the defining rule of each manual type, and nothing else.
 * payment = a credit line on cash/bank; receipt = a debit line on cash/bank;
 * contra = every line on cash/bank; journal = unrestricted.
 */
export function assertTypeRule(type: VoucherType, lines: NormalisedLine[], ledgers: Map<string, PostingLedger>): void {
  const cashBank = (line: NormalisedLine): boolean => ledgers.get(line.ledgerId)?.isCashOrBank === true;
  if (type === 'payment' && !lines.some((l) => l.credit.gt(0) && cashBank(l))) {
    throw new AppError('ACCOUNTING_TYPE_RULE_VIOLATED', { type, rule: 'payment_needs_cash_bank_credit' });
  }
  if (type === 'receipt' && !lines.some((l) => l.debit.gt(0) && cashBank(l))) {
    throw new AppError('ACCOUNTING_TYPE_RULE_VIOLATED', { type, rule: 'receipt_needs_cash_bank_debit' });
  }
  if (type === 'contra' && !lines.every(cashBank)) {
    throw new AppError('ACCOUNTING_TYPE_RULE_VIOLATED', { type, rule: 'contra_cash_bank_only' });
  }
}

export function assertTypeAllowed(type: VoucherType, hasSource: boolean): void {
  if (!isManualType(type) && !hasSource) throw new AppError('ACCOUNTING_TYPE_NOT_MANUAL', { type });
}

/** Swaps the side of every line (D16). */
export function swapSides(lines: NormalisedLine[]): NormalisedLine[] {
  return lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit }));
}
