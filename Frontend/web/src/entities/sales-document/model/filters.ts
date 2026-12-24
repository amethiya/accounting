import type { ReviewState } from '@books/shared';

import { isIsoDate } from '../../../shared/lib/dates.js';

/** What the status filter offers: the document's own status. Review states have their own filter. */
export const SALES_STATUS_FILTERS = ['draft', 'issued', 'posted', 'discarded', 'voided'] as const;
export type SalesStatusFilter = (typeof SALES_STATUS_FILTERS)[number];

export const SALES_REVIEW_FILTERS = ['draft', 'submitted', 'returned', 'approved', 'posted', 'discarded', 'voided'] as const satisfies readonly ReviewState[];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** URL filter keys of the sales lists (`useListQueryParams` owns page, pageSize, search and sort). */
export const SALES_FILTER_KEYS = ['status', 'reviewState', 'customerId', 'dateFrom', 'dateTo', 'overdue', 'derivedStatus'] as const;
export const SALES_SORT_KEYS = ['date', 'number', 'grandTotal', 'dueDate'] as const;
export type SalesSortKey = (typeof SALES_SORT_KEYS)[number];

export function parseSalesStatus(raw: string | undefined): SalesStatusFilter | undefined {
  return (SALES_STATUS_FILTERS as readonly string[]).includes(raw ?? '') ? (raw as SalesStatusFilter) : undefined;
}

export function parseSalesReviewState(raw: string | undefined): (typeof SALES_REVIEW_FILTERS)[number] | undefined {
  return (SALES_REVIEW_FILTERS as readonly string[]).includes(raw ?? '') ? (raw as (typeof SALES_REVIEW_FILTERS)[number]) : undefined;
}

export const parseSalesDate = (raw: string | undefined): string | undefined => (isIsoDate(raw) ? raw : undefined);
export const parseSalesId = (raw: string | undefined): string | undefined => (raw && UUID.test(raw) ? raw : undefined);

/** The derived-status filter values per type (T-1304 D5), the same words as `enums:salesDerivedStatus.<type>`. */
export const DERIVED_STATUS_VALUES = {
  quotation: ['open', 'accepted', 'declined', 'expired', 'converted'],
  proforma_invoice: ['open', 'partial', 'invoiced', 'expired'],
  sales_order: ['open', 'partial', 'fulfilled', 'closed'],
  delivery_challan: ['pending', 'partial', 'invoiced'],
} as const;

export function parseDerivedStatus(type: keyof typeof DERIVED_STATUS_VALUES, raw: string | undefined): string | undefined {
  return (DERIVED_STATUS_VALUES[type] as readonly string[]).includes(raw ?? '') ? raw : undefined;
}
