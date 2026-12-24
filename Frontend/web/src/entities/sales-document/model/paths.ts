import { SALES_SEGMENT } from '../../../shared/api/sales.js';
import type { SalesSegmentType } from '../../../shared/api/sales.js';

/** Where the invoice screens live (T-1311 D1). */
export const INVOICES_PATH = '/sales/invoices';
export const invoicePath = (id: string): string => `${INVOICES_PATH}/${id}`;
export const NEW_INVOICE_PATH = `${INVOICES_PATH}/new`;

/** The list, new-document and view routes of any sales document type (T-1312 D1: `/sales/quotations`, `/orders`, `/challans`, each with `/new` and `/:id`). */
export const salesListPath = (type: SalesSegmentType): string => `/sales/${SALES_SEGMENT[type]}`;
export const salesNewPath = (type: SalesSegmentType): string => `${salesListPath(type)}/new`;
export const salesDocumentPath = (type: SalesSegmentType, id: string): string => `${salesListPath(type)}/${id}`;

/** The `GET /sales/defaults` `features` key that switches each type on. Invoices are always on. */
export const SALES_TYPE_FEATURE_KEY = {
  quotation: 'quotations',
  proforma_invoice: 'proformaInvoices',
  sales_order: 'salesOrders',
  delivery_challan: 'deliveryChallans',
} as const;

/** Document types that have list and view pages in the app: `type in SALES_SEGMENT_TYPES` tells a link target from a type without a page (credit notes until T-1313). */
export { SALES_SEGMENT as SALES_SEGMENT_TYPES };

/** Credit notes (T-1313 D1): a list and a view; creation always starts from an invoice, so there is no `/new`. */
export const CREDIT_NOTES_PATH = '/sales/credit-notes';
export const creditNotePath = (id: string): string => `${CREDIT_NOTES_PATH}/${id}`;

/** The boxes of a proforma, an invoice or a challan. */
export const packingListPath = (documentId: string): string => `/sales/documents/${documentId}/packing-list`;

/** Agents and brokers who bring sales. */
export const AGENTS_PATH = '/sales/agents';

/** A partner's fees to invoice, in its own company only (M43). */
export const CLIENT_FEES_PATH = '/sales/client-fees';

/** Recurring invoice profiles (T-1313 D4). */
export const RECURRING_PATH = '/sales/recurring';
export const NEW_RECURRING_PATH = `${RECURRING_PATH}/new`;
export const recurringPath = (id: string): string => `${RECURRING_PATH}/${id}`;
