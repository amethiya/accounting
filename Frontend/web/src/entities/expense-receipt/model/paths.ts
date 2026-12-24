import { NEW_EXPENSE_PATH } from '../../expense/model/paths.js';

export const RECEIPTS_PATH = '/expenses/receipts';
/** "Create expense" from a receipt: the new-expense form with the receipt beside it (T-1512 D1c). */
export const newExpenseFromReceiptPath = (receiptId: string): string => `${NEW_EXPENSE_PATH}?receipt=${encodeURIComponent(receiptId)}`;
