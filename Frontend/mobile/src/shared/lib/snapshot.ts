import type { ReviewFieldKind } from '@books/shared';

import { enumText, noGstText, yesNo } from '../i18n';
import { formatDate, formatMoney, formatQuantity } from '../webShared';

const BANKING = { docType: 'bankingDocType', instrument: 'bankingInstrument', effect: 'bankingAllocationEffect' };
const STOCK = { reason: 'stockAdjustmentReason', direction: 'stockDirection' };

/** Which `enums` list names a field's value, per document type. A test keeps this equal to the web's `snapshotEnums.ts`. */
export const SNAPSHOT_ENUMS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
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

type Cell = { value: string | null; display?: string | null | undefined } | undefined;

/** One value of a document under review, as text. Money stays a string from the server to the screen. */
export function cellText(kind: ReviewFieldKind, key: string, cell: Cell, documentType: string): string {
  if (!cell) return '';
  if (cell.display) return cell.display;
  const { value } = cell;
  if (value === null || value === '') return key === 'gstRate' ? noGstText() : '';
  if (kind === 'money') return formatMoney(value);
  if (kind === 'date') return formatDate(value);
  if (kind === 'number') return key === 'quantity' ? formatQuantity(value) : value;
  if (kind === 'enum') {
    if (value === 'yes' || value === 'no') return yesNo(value);
    const name = SNAPSHOT_ENUMS[documentType]?.[key];
    return name ? enumText(name, value) : value;
  }
  return value;
}
