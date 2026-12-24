import type { ExpensePaymentMode, ExpenseStatus, ReviewState } from '@books/shared';

import { isIsoDate } from '../../../shared/lib/dates.js';

/** What the status filter offers: the expense's own status. Review states have their own filter. */
export const EXPENSE_STATUS_FILTERS = ['draft', 'posted', 'discarded', 'voided'] as const satisfies readonly ExpenseStatus[];
export const EXPENSE_REVIEW_FILTERS = ['draft', 'submitted', 'returned', 'approved', 'posted', 'discarded', 'voided'] as const satisfies readonly ReviewState[];
export const EXPENSE_PAYMENT_FILTERS = ['paid', 'payable'] as const satisfies readonly ExpensePaymentMode[];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** URL filter keys of the expense list (`useListQueryParams` owns page, pageSize, search and sort). */
export const EXPENSE_FILTER_KEYS = ['status', 'reviewState', 'paymentMode', 'categoryId', 'partyId', 'paidFromLedgerId', 'dateFrom', 'dateTo', 'hasReceipt'] as const;
export const EXPENSE_SORT_KEYS = ['date', 'number', 'grandTotal'] as const;
export type ExpenseSortKey = (typeof EXPENSE_SORT_KEYS)[number];

const oneOf = <T extends string>(list: readonly T[], raw: string | undefined): T | undefined => ((list as readonly string[]).includes(raw ?? '') ? (raw as T) : undefined);

export const parseExpenseStatus = (raw: string | undefined) => oneOf(EXPENSE_STATUS_FILTERS, raw);
export const parseExpenseReviewState = (raw: string | undefined) => oneOf(EXPENSE_REVIEW_FILTERS, raw);
export const parseExpensePaymentMode = (raw: string | undefined) => oneOf(EXPENSE_PAYMENT_FILTERS, raw);
export const parseExpenseDate = (raw: string | undefined): string | undefined => (isIsoDate(raw) ? raw : undefined);
export const parseExpenseId = (raw: string | undefined): string | undefined => (raw && UUID.test(raw) ? raw : undefined);
