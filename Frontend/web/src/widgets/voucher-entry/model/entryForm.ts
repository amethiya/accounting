import { VOUCHER_MAX_LINES, voucherInputBody } from '@books/shared';
import type { VoucherDetailView, VoucherInputBody } from '@books/shared';

import type { LedgerOption } from '../../../entities/ledger/index.js';
import type { JournalPrefill } from '../../../entities/voucher/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { encodeFieldIssue, translateApiError, translateFieldIssue, zodIssueToken } from '../../../shared/i18n/index.js';
import { cellAmount, completeTypedAmount, isPositiveMoney, normalizeDecimalInput, subMoney, sumMoney, absMoney, compareMoney } from '../../../shared/lib/money.js';

/** One line of the entry grid. Amounts are the text typed (decimal strings, never numbers); one side per line. */
export interface EntryLine {
  ledger: LedgerOption | null;
  debit: string;
  credit: string;
  narration: string;
  /** M21: the cost centre this line is tagged with; empty for none. */
  costCentreId: string;
}

export interface EntryValues {
  date: string;
  narration: string;
  reference: string;
  referenceDate: string;
  lines: EntryLine[];
}

export const MAX_ENTRY_LINES = VOUCHER_MAX_LINES;
export const INITIAL_ROWS = 2;
export type AmountColumn = 'debit' | 'credit';
export type CellColumn = 'ledger' | 'debit' | 'credit' | 'narration';

/** The DOM id of one grid cell, so the keyboard handler can focus it. */
export function cellId(baseId: string, row: number, column: CellColumn): string {
  return `${baseId}-r${row}-${column}`;
}

export function blankLine(): EntryLine {
  return { ledger: null, debit: '', credit: '', narration: '', costCentreId: '' };
}

export function blankEntry(date: string): EntryValues {
  return { date, narration: '', reference: '', referenceDate: '', lines: Array.from({ length: INITIAL_ROWS }, blankLine) };
}

/** Zero reads as an empty cell in the grid; the typed side keeps its two decimals. */
function sideText(amount: string): string {
  return isPositiveMoney(amount) ? amount : '';
}

export function voucherToEntry(voucher: VoucherDetailView): EntryValues {
  return {
    date: voucher.date,
    narration: voucher.narration ?? '',
    reference: voucher.reference ?? '',
    referenceDate: voucher.referenceDate ?? '',
    lines: voucher.lines.map((line) => ({
      ledger: { id: line.ledger.id, name: line.ledger.name, groupName: line.ledger.groupName },
      debit: sideText(line.debit),
      credit: sideText(line.credit),
      narration: line.narration ?? '',
      costCentreId: line.costCentreId ?? '',
    })),
  };
}

/** A prefill from another screen as the form's starting values: its lines, then the blank rows the form always offers. */
export function prefillToEntry(prefill: JournalPrefill): EntryValues {
  return {
    date: prefill.date,
    narration: prefill.narration,
    reference: prefill.reference ?? '',
    referenceDate: prefill.referenceDate ?? '',
    lines: prefill.lines.map((line) => ({ ledger: { ...line.ledger }, debit: sideText(line.debit), credit: sideText(line.credit), narration: line.narration ?? '', costCentreId: line.costCentreId ?? '' })),
  };
}

export function isBlankLine(line: EntryLine): boolean {
  return !line.ledger && line.debit.trim() === '' && line.credit.trim() === '' && line.narration.trim() === '';
}

export function hasPositiveAmount(line: EntryLine): boolean {
  return isPositiveMoney(cellAmount(line.debit)) || isPositiveMoney(cellAmount(line.credit));
}

export interface EntryTotals {
  debit: string;
  credit: string;
  /** Unsigned difference between the two totals. */
  difference: string;
  higher: 'debit' | 'credit' | 'none';
  /** Equal, and more than zero: the only state that can be saved. */
  balanced: boolean;
}

/** Live totals, exact: string arithmetic on scaled integers, never floating point. */
export function computeTotals(lines: readonly EntryLine[]): EntryTotals {
  const debit = sumMoney(lines.map((l) => cellAmount(l.debit)));
  const credit = sumMoney(lines.map((l) => cellAmount(l.credit)));
  const diff = subMoney(debit, credit);
  const order = compareMoney(debit, credit);
  return {
    debit,
    credit,
    difference: absMoney(diff),
    higher: order === 0 ? 'none' : order > 0 ? 'debit' : 'credit',
    balanced: order === 0 && isPositiveMoney(debit),
  };
}

/**
 * What `=` in an empty amount cell fills: the amount that would balance the entry if this cell
 * took it, or null when the other side is not ahead (nothing to fill).
 */
export function balancingAmount(lines: readonly EntryLine[], rowIndex: number, column: AmountColumn): string | null {
  const others = lines.filter((_, i) => i !== rowIndex);
  const debit = sumMoney(others.map((l) => cellAmount(l.debit)));
  const credit = sumMoney(others.map((l) => cellAmount(l.credit)));
  const needed = column === 'debit' ? subMoney(credit, debit) : subMoney(debit, credit);
  return isPositiveMoney(needed) ? needed : null;
}

/** Strips a typed amount to digits and one point, at most two decimals and 14 integer digits. No signs, no letters. */
export function sanitizeAmountInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const point = cleaned.indexOf('.');
  if (point === -1) return cleaned.slice(0, 14);
  const integer = cleaned.slice(0, point).slice(0, 14);
  const fraction = cleaned.slice(point + 1).replace(/\./g, '').slice(0, 2);
  return `${integer}.${fraction}`;
}

/** On leaving an amount cell: a valid amount becomes its canonical two-decimal text; anything else is left as typed. */
export function settleAmount(raw: string): string {
  if (raw.trim() === '' || raw.trim() === '.') return '';
  const normalised = normalizeDecimalInput(completeTypedAmount(raw), 2);
  if (normalised === null) return raw;
  const [integer = '0', fraction = ''] = normalised.split('.');
  return `${integer}.${fraction.padEnd(2, '0')}`;
}

export interface BuiltEntry {
  body: Omit<VoucherInputBody, 'type'>;
  /** The form row each payload line came from (blank rows are left out), to put a server problem back on the right row. */
  rowMap: number[];
}

/** The request body from the grid: filled rows only, amounts as canonical decimal strings. */
export function buildEntry(values: EntryValues): BuiltEntry {
  const rowMap: number[] = [];
  const lines: VoucherInputBody['lines'] = [];
  values.lines.forEach((line, index) => {
    if (isBlankLine(line)) return;
    rowMap.push(index);
    const narration = line.narration.trim();
    lines.push({
      ledgerId: line.ledger?.id ?? '',
      debit: cellAmount(line.debit),
      credit: cellAmount(line.credit),
      ...(narration ? { narration } : {}),
      ...(line.costCentreId ? { costCentreId: line.costCentreId } : {}),
    });
  });
  const narration = values.narration.trim();
  const reference = values.reference.trim();
  return {
    rowMap,
    body: {
      date: values.date,
      ...(narration ? { narration } : {}),
      ...(reference ? { reference } : {}),
      ...(values.referenceDate ? { referenceDate: values.referenceDate } : {}),
      lines,
    },
  };
}

export type EntryErrorPath =
  | 'date'
  | 'narration'
  | 'reference'
  | 'referenceDate'
  | `lines.${number}.ledger`
  | `lines.${number}.debit`
  | `lines.${number}.credit`
  | `lines.${number}.narration`
  | `lines.${number}.costCentreId`;

export interface EntryProblem {
  path: EntryErrorPath;
  /** A field-error token (`useFieldErrorText` turns it into text in the active language). */
  token: string;
}

/**
 * Checks the entry with the same shared schema the API uses, plus the one thing the schema
 * cannot say about a half-filled grid (a line with an amount but no ledger).
 */
export function validateEntry(values: EntryValues, built: BuiltEntry): EntryProblem[] {
  const problems: EntryProblem[] = [];
  const byRow = new Set<string>();
  const push = (path: EntryErrorPath, token: string) => {
    if (byRow.has(path)) return;
    byRow.add(path);
    problems.push({ path, token });
  };

  built.rowMap.forEach((formRow) => {
    const line = values.lines[formRow];
    if (!line) return;
    if (!line.ledger) push(`lines.${formRow}.ledger`, encodeFieldIssue({ code: 'REQUIRED' }));
  });

  const parsed = voucherInputBody.safeParse({ type: 'journal', ...built.body });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const [head, index, field] = issue.path;
      if (head === 'lines' && typeof index === 'number' && typeof field === 'string') {
        const formRow = built.rowMap[index];
        if (formRow === undefined) continue;
        if (field === 'ledgerId') {
          // Already reported as "required" above when the ledger is missing.
          continue;
        }
        if (field === 'debit' || field === 'credit' || field === 'narration') {
          push(`lines.${formRow}.${field}`, zodIssueToken(issue));
        }
      } else if (head === 'date' || head === 'narration' || head === 'reference' || head === 'referenceDate') {
        push(head, zodIssueToken(issue));
      }
    }
  }
  return problems;
}

const LINE_PATH = /^lines\.(\d+)\.(ledgerId|debit|credit|narration|costCentreId)$/;

export interface ServerErrorMapping {
  /** Cell/field problems to show in place. */
  problems: EntryProblem[];
  /** Page-level text for what has no cell, or null. */
  banner: string | null;
  /** The voucher changed under us (version conflict): reload before saving again. */
  stale: boolean;
}

/**
 * Puts an API failure back on the grid (T-0805 D7): `lines.<i>.ledgerId` and `.debit` land on
 * that row's cell (after mapping the payload index back to the form row), header problems on
 * their field, and everything else becomes a banner. A type-rule violation gets its own
 * translated rule wording instead of the raw rule code.
 */
export function mapServerError(
  error: unknown,
  built: BuiltEntry,
  translateRule: (rule: string) => string | null,
): ServerErrorMapping {
  if (!(error instanceof ApiError)) return { problems: [], banner: translateApiError(error), stale: false };

  const problems: EntryProblem[] = [];
  const leftovers: string[] = [];
  for (const [field, issues] of Object.entries(error.fieldIssues ?? {})) {
    const issue = issues[0];
    if (!issue) continue;
    const token = encodeFieldIssue(issue);
    const match = LINE_PATH.exec(field);
    if (match) {
      const formRow = built.rowMap[Number(match[1])];
      if (formRow !== undefined) {
        const column = match[2] === 'ledgerId' ? 'ledger' : match[2];
        problems.push({ path: `lines.${formRow}.${column}` as EntryErrorPath, token });
        continue;
      }
    }
    if (field === 'date' || field === 'narration' || field === 'reference' || field === 'referenceDate') {
      problems.push({ path: field, token });
      continue;
    }
    leftovers.push(translateFieldIssue(issue, undefined));
  }

  if (error.reason === 'ACCOUNTING_TYPE_RULE_VIOLATED') {
    const rule = typeof error.params?.rule === 'string' ? translateRule(error.params.rule) : null;
    return { problems, banner: rule ?? translateApiError(error), stale: false };
  }

  const stale = error.reason === 'ACCOUNTING_VERSION_CONFLICT' || error.reason === 'ACCOUNTING_VOUCHER_STATE_INVALID';
  // A generic "invalid request" next to cells that already say what is wrong adds nothing.
  const generic = error.reason === undefined || error.reason === 'REQUEST_VALIDATION_FAILED';
  const parts = problems.length > 0 && generic ? leftovers : [translateApiError(error), ...leftovers];
  return { problems, banner: parts.length > 0 ? parts.join(' ') : null, stale };
}

/** A comparable text of an entry, ignoring blank rows at the end, to tell whether the user changed anything. */
export function entrySnapshot(values: Partial<EntryValues>): string {
  const lines = [...(values.lines ?? [])];
  while (lines.length > 0 && isBlankLine(lines[lines.length - 1] as EntryLine)) lines.pop();
  return JSON.stringify({
    date: values.date ?? '',
    narration: values.narration ?? '',
    reference: values.reference ?? '',
    referenceDate: values.referenceDate ?? '',
    lines: lines.map((l) => [l.ledger?.id ?? '', l.debit, l.credit, l.narration, l.costCentreId]),
  });
}
