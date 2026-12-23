import type { PortalKindCounts, PortalUploadKind, PortalUploadStatus, PortalUploadView } from '@books/shared';

export const PAPERS_PATH = '/papers';
export const PRACTICE_PAPERS_PATH = '/practice/papers';
export const PRACTICE_CUSTOMER_LOGINS_PATH = '/practice/papers/customers';

/** Up to this day of a month people are still sending the papers of the month before. */
const PREVIOUS_MONTH_UNTIL = 20;
const MONTHS_OFFERED = 24;

const key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

/** The month most papers sent today belong to: last month while its return is being prepared, this month after that. */
export function usualPeriod(today: Date = new Date()): string {
  return key(today.getDate() <= PREVIOUS_MONTH_UNTIL ? new Date(today.getFullYear(), today.getMonth() - 1, 1) : today);
}

/** This month and the two years before it, newest first. */
export function recentPeriods(today: Date = new Date()): string[] {
  return Array.from({ length: MONTHS_OFFERED }, (_, i) => key(new Date(today.getFullYear(), today.getMonth() - i, 1)));
}

export const isPeriod = (value: string | undefined): value is string => /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(value ?? '');

export const totalOf = (kinds: PortalKindCounts): number => Object.values(kinds).reduce((sum, n) => sum + n, 0);

/** What the accountant can turn a paper into with one click. The server reads PDF, Excel and CSV statements, and PDF or photo receipts. */
export function usesOf(paper: { kind: PortalUploadKind; status: PortalUploadStatus; contentType: string; used: unknown }): 'statement' | 'expense_receipt' | null {
  if (paper.used !== null) return null;
  const image = paper.contentType.startsWith('image/');
  if (paper.kind === 'bank_statement') return image ? null : 'statement';
  if (paper.kind === 'expense') return image || paper.contentType === 'application/pdf' ? 'expense_receipt' : null;
  return null;
}

/** A paper on screen, in one customer's list or in the firm's inbox. */
export type PaperItem = Omit<PortalUploadView, 'canRemove'> & { canRemove: boolean; company: { id: string; name: string } };

/** Where the accountant types a bill in by hand. */
export const entryPathOf = (kind: PortalUploadKind): string | null =>
  kind === 'purchase_bill' ? '/purchase/bills/new' : kind === 'sales_bill' ? '/sales/invoices/new' : kind === 'expense' ? '/expenses/new' : null;

/** The page of what the paper became. */
export const usedPathOf = (used: NonNullable<PortalUploadView['used']>): string =>
  used.as === 'statement' ? `/statement/uploads?panel=${used.id}` : `/expenses/receipts?focus=${used.id}`;
