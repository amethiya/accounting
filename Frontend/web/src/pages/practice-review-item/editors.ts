import type { ComponentType } from 'react';

import { ContraReviewEditor, PaymentReviewEditor, ReceiptReviewEditor } from './BankingReviewEditors.js';
import { CreditNoteReviewEditor } from './CreditNoteReviewEditor.js';
import { DebitNoteReviewEditor } from './DebitNoteReviewEditor.js';
import { ExpenseAside, ExpenseReviewEditor } from './ExpenseReviewEditor.js';
import { ManualVoucherEditor } from './ManualVoucherEditor.js';
import type { ReviewEditorProps } from './ManualVoucherEditor.js';
import { PurchaseBillAside, PurchaseBillReviewEditor, PurchaseOrderReviewEditor } from './PurchaseBillReviewEditor.js';
import { SalesInvoiceReviewEditor } from './SalesInvoiceReviewEditor.js';
import { ChallanReviewEditor, ProformaReviewEditor, QuotationReviewEditor, SalesOrderReviewEditor } from './SalesOrderLikeReviewEditors.js';
import { StockAdjustmentReviewEditor, StockTransferReviewEditor } from './StockReviewEditors.js';
import { MANUAL_VOUCHER_DOCUMENT } from '../../entities/review-item/index.js';

export type { ReviewEditorProps };

/**
 * The per-type editors the review screen can open (T-1102 D6). A type without an entry shows Edit
 * disabled with "Edit in {{module}}". The registry lives here, at the page, because the editors are
 * widgets and widgets do not import each other.
 */
export const REVIEW_EDITORS: Readonly<Record<string, ComponentType<ReviewEditorProps>>> = {
  [MANUAL_VOUCHER_DOCUMENT]: ManualVoucherEditor,
  stock_transfer: StockTransferReviewEditor,
  stock_adjustment: StockAdjustmentReviewEditor,
  sales_invoice: SalesInvoiceReviewEditor,
  quotation: QuotationReviewEditor,
  proforma_invoice: ProformaReviewEditor,
  sales_order: SalesOrderReviewEditor,
  delivery_challan: ChallanReviewEditor,
  credit_note: CreditNoteReviewEditor,
  purchase_bill: PurchaseBillReviewEditor,
  purchase_order: PurchaseOrderReviewEditor,
  debit_note: DebitNoteReviewEditor,
  expense: ExpenseReviewEditor,
  receipt: ReceiptReviewEditor,
  payment: PaymentReviewEditor,
  contra: ContraReviewEditor,
};

/** Optional extra shown next to the review snapshot, per document type (T-1412: the bill's source files). */
export type ReviewAsideProps = { documentId: string; companyId: string };
export const REVIEW_ASIDES: Readonly<Record<string, ComponentType<ReviewAsideProps>>> = {
  purchase_bill: PurchaseBillAside,
  purchase_order: PurchaseBillAside,
  debit_note: PurchaseBillAside,
  expense: ExpenseAside,
};
