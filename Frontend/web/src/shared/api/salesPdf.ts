import { apiFetchBlob } from './client.js';
import type { BlobDownload } from './client.js';

/**
 * Sales PDFs (T-1307 contract, T-1314). The API needs the `Authorization` and `X-Company-Id` headers, which a plain
 * link cannot send, so the bytes are fetched through `apiFetchBlob` and shown from a blob URL. Nothing here reads the
 * file's contents or touches money.
 */

export type SalesPdfType = 'sales_invoice' | 'quotation' | 'proforma_invoice' | 'sales_order' | 'delivery_challan' | 'credit_note';
export type SalesPdfCopy = 'original' | 'duplicate' | 'triplicate';

const PDF_SEGMENT = {
  sales_invoice: 'invoices',
  quotation: 'quotations',
  proforma_invoice: 'proformas',
  sales_order: 'orders',
  delivery_challan: 'challans',
  credit_note: 'credit-notes',
} as const satisfies Record<SalesPdfType, string>;

/** Only invoices and challans print in copies (Rule 48, Q-SAL-18 A). */
export const hasPdfCopies = (type: SalesPdfType): boolean => type === 'sales_invoice' || type === 'delivery_challan';

export function fetchSalesPdf(
  type: SalesPdfType,
  id: string,
  options: { copy?: SalesPdfCopy; download?: boolean; signal?: AbortSignal } = {},
): Promise<BlobDownload> {
  const query: Record<string, string> = {};
  if (hasPdfCopies(type) && options.copy) query.copy = options.copy;
  if (options.download) query.download = '1';
  return apiFetchBlob(`/sales/${PDF_SEGMENT[type]}/${encodeURIComponent(id)}/pdf`, query, options.signal);
}

/** The packing list of a proforma, an invoice or a challan. */
export const fetchPackingListPdf = (documentId: string, download: boolean): Promise<BlobDownload> =>
  apiFetchBlob(`/sales/documents/${encodeURIComponent(documentId)}/packing-list/pdf`, download ? { download: '1' } : {});
