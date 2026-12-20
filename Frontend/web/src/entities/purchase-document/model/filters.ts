import type { ReviewState } from '@books/shared';

import { isIsoDate } from '../../../shared/lib/dates.js';

/** What the status filter offers: the document's own status. Review states have their own filter. */
export const PURCHASE_STATUS_FILTERS = ['draft', 'issued', 'posted', 'discarded', 'voided'] as const;
/** An order is never posted, so its Status filter leaves that out. */
export const PURCHASE_ORDER_STATUS_FILTERS = ['draft', 'issued', 'discarded', 'voided'] as const;
/** A debit note is never issued: it is a draft, then posted (or discarded, or cancelled). */
export const PURCHASE_DEBIT_STATUS_FILTERS = ['draft', 'posted', 'discarded', 'voided'] as const;
export type PurchaseStatusFilter = (typeof PURCHASE_STATUS_FILTERS)[number];

export const PURCHASE_REVIEW_FILTERS = ['draft', 'submitted', 'returned', 'approved', 'posted', 'discarded', 'voided'] as const satisfies readonly ReviewState[];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** URL filter keys of the purchase lists (`useListQueryParams` owns page, pageSize, search and sort). */
export const PURCHASE_FILTER_KEYS = ['status', 'reviewState', 'supplierId', 'dateFrom', 'dateTo', 'overdue', 'derivedStatus', 'kind'] as const;
export const PURCHASE_SORT_KEYS = ['date', 'number', 'grandTotal', 'dueDate', 'supplierBillDate', 'expectedDate'] as const;

/** The fulfilment states of a purchase order (T-1404 D4), for the Billing filter. */
export const PURCHASE_DERIVED_FILTERS = ['open', 'partial', 'billed', 'closed'] as const;
export type PurchaseDerivedStatus = (typeof PURCHASE_DERIVED_FILTERS)[number];

export function parsePurchaseDerived(raw: string | undefined): PurchaseDerivedStatus | undefined {
  return (PURCHASE_DERIVED_FILTERS as readonly string[]).includes(raw ?? '') ? (raw as PurchaseDerivedStatus) : undefined;
}
/** The two kinds of debit note (T-1405 D2), for the Kind filter. */
export const PURCHASE_DEBIT_KIND_FILTERS = ['return', 'adjustment'] as const;

export function parsePurchaseDebitKind(raw: string | undefined): (typeof PURCHASE_DEBIT_KIND_FILTERS)[number] | undefined {
  return (PURCHASE_DEBIT_KIND_FILTERS as readonly string[]).includes(raw ?? '') ? (raw as (typeof PURCHASE_DEBIT_KIND_FILTERS)[number]) : undefined;
}
export type PurchaseSortKey = (typeof PURCHASE_SORT_KEYS)[number];

export function parsePurchaseStatus(raw: string | undefined): PurchaseStatusFilter | undefined {
  return (PURCHASE_STATUS_FILTERS as readonly string[]).includes(raw ?? '') ? (raw as PurchaseStatusFilter) : undefined;
}

export function parsePurchaseReviewState(raw: string | undefined): (typeof PURCHASE_REVIEW_FILTERS)[number] | undefined {
  return (PURCHASE_REVIEW_FILTERS as readonly string[]).includes(raw ?? '') ? (raw as (typeof PURCHASE_REVIEW_FILTERS)[number]) : undefined;
}

export const parsePurchaseDate = (raw: string | undefined): string | undefined => (isIsoDate(raw) ? raw : undefined);
export const parsePurchaseId = (raw: string | undefined): string | undefined => (raw && UUID.test(raw) ? raw : undefined);
