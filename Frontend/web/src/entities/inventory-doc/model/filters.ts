import { isIsoDate } from '../../../shared/lib/dates.js';

export const INVENTORY_DOC_STATUSES = ['draft', 'posted', 'voided', 'discarded'] as const;
export type InventoryDocStatusFilter = (typeof INVENTORY_DOC_STATUSES)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** URL filter keys of the stock-document lists (`useListQueryParams` owns page, pageSize, search and sort). */
export const INVENTORY_DOC_FILTER_KEYS = ['status', 'dateFrom', 'dateTo', 'godownId', 'itemId'] as const;
export const INVENTORY_DOC_SORT_KEYS = ['date', 'number'] as const;

/** A status from the URL, or `undefined` for anything else (an unknown value is dropped, never sent). */
export function parseDocStatus(raw: string | undefined): InventoryDocStatusFilter | undefined {
  return (INVENTORY_DOC_STATUSES as readonly string[]).includes(raw ?? '') ? (raw as InventoryDocStatusFilter) : undefined;
}

export const parseDocDate = (raw: string | undefined): string | undefined => (isIsoDate(raw) ? raw : undefined);
export const parseDocId = (raw: string | undefined): string | undefined => (raw && UUID.test(raw) ? raw : undefined);
