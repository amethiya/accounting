/**
 * Where a stock document's own page lives, by the ledger row's `documentType`. A type with no
 * entry renders as plain text (T-1207 D4). T-1208 (documents web) adds `stock_transfer` and
 * `stock_adjustment` here when it creates those pages.
 */
const STOCK_DOCUMENT_ROUTES: Readonly<Record<string, (id: string) => string>> = {
  stock_transfer: (id) => `/inventory/transfers/${id}`,
  stock_adjustment: (id) => `/inventory/adjustments/${id}`,
  sales_invoice: (id) => `/sales/invoices/${id}`,
  delivery_challan: (id) => `/sales/challans/${id}`,
  credit_note: (id) => `/sales/credit-notes/${id}`,
  purchase_bill: (id) => `/purchase/bills/${id}`,
  debit_note: (id) => `/purchase/debit-notes/${id}`,
};

/** The page for a stock document, or `null` when no page exists for its type yet. */
export function stockDocumentPath(documentType: string | null, documentId: string | null): string | null {
  if (!documentType || !documentId) return null;
  const build = STOCK_DOCUMENT_ROUTES[documentType];
  return build ? build(documentId) : null;
}
