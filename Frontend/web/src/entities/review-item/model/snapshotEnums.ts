import type { EnumName } from '../../../shared/i18n/index.js';

/** The `enums` namespace entry that labels a snapshot field's wire value, by the field's key. */
export type SnapshotEnumMap = Readonly<Record<string, EnumName>>;

const BANKING: SnapshotEnumMap = { docType: 'bankingDocType', instrument: 'bankingInstrument', effect: 'bankingAllocationEffect' };
const STOCK: SnapshotEnumMap = { reason: 'stockAdjustmentReason', direction: 'stockDirection' };

/**
 * Per-document-type snapshot field mappings (T-4217 D2). A snapshot field of kind `enum` is shown as its
 * translated label through the entry for its document type; a new document type adds its own entry here.
 * Fields with no entry (and values with no label) show their raw value; `yes`/`no` values are labelled
 * generically, so boolean fields need no entry.
 */
export const SNAPSHOT_ENUMS_BY_DOCUMENT: Readonly<Record<string, SnapshotEnumMap>> = {
  manual_voucher: { type: 'voucherType' },
  stock_transfer: STOCK,
  stock_adjustment: STOCK,
  sales_invoice: {},
  quotation: {},
  proforma_invoice: {},
  sales_order: {},
  delivery_challan: {},
  credit_note: { kind: 'creditNoteKind' },
  purchase_bill: { itc: 'itcEligibility' },
  purchase_order: { itc: 'itcEligibility' },
  debit_note: { kind: 'debitNoteKind', itc: 'itcEligibility' },
  expense: { paymentMode: 'expensePaymentMode', itc: 'itcEligibility' },
  receipt: BANKING,
  payment: BANKING,
  contra: BANKING,
};

/** Without a document type (a caller that does not know it) only the type-independent fields are mapped. */
const FALLBACK: SnapshotEnumMap = { type: 'voucherType' };

export function snapshotEnumFor(documentType: string | undefined, fieldKey: string): EnumName | undefined {
  return (documentType ? SNAPSHOT_ENUMS_BY_DOCUMENT[documentType] : FALLBACK)?.[fieldKey];
}
