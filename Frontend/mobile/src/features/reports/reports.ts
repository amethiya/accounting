import type { ReportKey, ReportTableView } from '@books/shared';

import { toIsoDate } from '../../shared/lib/dates';

export type ReportGroup = 'money' | 'profit' | 'stock' | 'more';
/** range: between two dates. asOf: on one day. now: as things stand. */
type Period = 'range' | 'asOf' | 'now';

/** The reports the phone shows, most wanted first. The website has all of them. */
export const REPORTS = [
  { key: 'sales_register', group: 'money', period: 'range' },
  { key: 'item_wise_sales', group: 'money', period: 'range' },
  { key: 'customer_summary', group: 'money', period: 'range' },
  { key: 'receivables', group: 'money', period: 'asOf' },
  { key: 'payables', group: 'money', period: 'asOf' },
  { key: 'profit_and_loss', group: 'profit', period: 'range' },
  { key: 'balance_sheet', group: 'profit', period: 'asOf' },
  { key: 'cash_flow', group: 'profit', period: 'range' },
  { key: 'stock_summary', group: 'stock', period: 'now' },
  { key: 'low_stock', group: 'stock', period: 'now' },
  { key: 'purchase_register', group: 'more', period: 'range' },
  { key: 'expense_category_summary', group: 'more', period: 'range' },
  { key: 'trial_balance', group: 'more', period: 'range' },
] as const satisfies readonly { key: ReportKey; group: ReportGroup; period: Period }[];
export type PhoneReport = (typeof REPORTS)[number];
export const REPORT_GROUPS: readonly ReportGroup[] = ['money', 'profit', 'stock', 'more'];
export const isStock = (r: PhoneReport): boolean => r.group === 'stock';

export const RANGES = ['thisMonth', 'lastMonth', 'thisYear', 'lastYear'] as const;
export type Range = (typeof RANGES)[number];
export const DAYS = ['today', 'lastMonth', 'lastYear'] as const;
export type Day = (typeof DAYS)[number];

/** Financial years run April to March, and a report may not cross from one into the next. */
const yearStart = (today: Date) => (today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1);

export function rangeDates(range: Range, today = new Date()): { dateFrom: string; dateTo: string } {
  const y = today.getFullYear();
  const m = today.getMonth();
  const fy = yearStart(today);
  const [from, to] = {
    thisMonth: [new Date(y, m, 1), today],
    lastMonth: [new Date(y, m - 1, 1), new Date(y, m, 0)],
    thisYear: [new Date(fy, 3, 1), today],
    lastYear: [new Date(fy - 1, 3, 1), new Date(fy, 2, 31)],
  }[range] as [Date, Date];
  return { dateFrom: toIsoDate(from), dateTo: toIsoDate(to) };
}

export function dayOf(day: Day, today = new Date()): string {
  if (day === 'today') return toIsoDate(today);
  return toIsoDate(day === 'lastMonth' ? new Date(today.getFullYear(), today.getMonth(), 0) : new Date(yearStart(today), 2, 31));
}

type Column = ReportTableView['columns'][number];
type TableRow = ReportTableView['rows'][number];
const MONEY: readonly Column['kind'][] = ['money', 'signed_money', 'balance'];

const SIDES = [['closingDr', 'Dr'], ['closingCr', 'Cr']] as const;

export interface ReportLine {
  title: string;
  /** The figure this line is about: the last amount of the row, or the last number when it has none. */
  amount: string;
  /** Everything else, with its heading, for when the line is opened. */
  rest: { label: string; value: string }[];
}

/** A phone has no room for columns, so a row shows its name and main figure, and opens for the rest. */
export function lineOf(columns: readonly Column[], row: TableRow): ReportLine {
  const filled = columns.filter((c) => row.cells[c.key]);
  const first = filled.find((c) => c.kind === 'text') ?? filled[0];
  const money = columns.filter((c) => MONEY.includes(c.kind));
  // A trial balance keeps its last figure in one of two columns, so the filled one counts and says which side it is.
  const side = row.kind === 'total' ? undefined : SIDES.find(([key]) => row.cells[key] && money.some((c) => c.key === key));
  const main = money.find((c) => c.key === side?.[0]) ?? money.at(-1) ?? columns.filter((c) => c.kind === 'quantity' || c.kind === 'count').at(-1);
  return {
    title: first ? (row.cells[first.key] ?? '') : '',
    amount: main && main !== first ? [row.cells[main.key], side?.[1]].filter(Boolean).join(' ') : '',
    rest: filled.filter((c) => c !== first && c !== main).map((c) => ({ label: c.label, value: row.cells[c.key] ?? '' })),
  };
}
