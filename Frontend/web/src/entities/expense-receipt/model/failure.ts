import { EXPENSE_RECEIPT_FAILURE_CODES } from '@books/shared';
import type { ExpenseReceiptFailure } from '@books/shared';

import type { ExpensesT } from '../../../shared/i18n/index.js';

const KNOWN = new Set<string>(EXPENSE_RECEIPT_FAILURE_CODES);

/** The translated reason a receipt failed; an unknown code falls back to the generic wording. */
export function receiptFailureText(t: ExpensesT, code: ExpenseReceiptFailure | string | null): string {
  if (code !== null && KNOWN.has(code)) return t(`expenses:receipts.failure.${code as ExpenseReceiptFailure}`);
  return t('expenses:receipts.failure.generic');
}

const WARNINGS = ['RECEIPT_PAGES_TRUNCATED', 'RECEIPT_DATE_AMBIGUOUS', 'RECEIPT_MULTIPLE_TOTALS', 'RECEIPT_TAX_MISMATCH', 'RECEIPT_GSTIN_CHECKSUM_FAILED', 'RECEIPT_LOW_CONFIDENCE'] as const;
type ReceiptWarning = (typeof WARNINGS)[number];

/** The parser's warning codes in plain words; an unknown code is not shown. */
export function receiptWarningText(t: ExpensesT, code: string): string | null {
  return (WARNINGS as readonly string[]).includes(code) ? t(`expenses:receipts.warning.${code as ReceiptWarning}`) : null;
}
