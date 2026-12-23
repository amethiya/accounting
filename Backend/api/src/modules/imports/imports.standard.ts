import type { ImportGroupKey, ImportVoucherType, LedgerNature } from '@books/shared';

/** Standard group and voucher-type names of Tally and BUSY, matched on letters and digits only. */
export const squash = (s: string): string => s.toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{N}]/gu, '');

const GROUPS: Array<[ImportGroupKey, string[]]> = [
  ['capital_account', ['Capital Account', 'Capital']],
  ['reserves_surplus', ['Reserves & Surplus', 'Retained Earnings']],
  ['loans_liability', ['Loans (Liability)', 'Loans Liability']],
  ['secured_loans', ['Secured Loans']],
  ['unsecured_loans', ['Unsecured Loans']],
  ['bank_od_cc', ['Bank OD / CC Accounts', 'Bank OD A/c', 'Bank OCC A/c', 'Bank O/D Account', 'Bank OD Accounts']],
  ['current_liabilities', ['Current Liabilities']],
  ['sundry_creditors', ['Sundry Creditors', 'Creditors', 'Suppliers']],
  ['duties_taxes', ['Duties & Taxes']],
  ['provisions', ['Provisions', 'Provisions/Expenses Payable']],
  ['fixed_assets', ['Fixed Assets']],
  ['investments', ['Investments']],
  ['current_assets', ['Current Assets']],
  ['stock_in_hand', ['Stock-in-Hand', 'Closing Stock']],
  ['sundry_debtors', ['Sundry Debtors', 'Debtors', 'Customers']],
  ['cash_in_hand', ['Cash-in-Hand', 'Cash']],
  ['bank_accounts', ['Bank Accounts', 'Bank Account', 'Bank']],
  ['loans_advances_asset', ['Loans & Advances (Asset)', 'Loans & Advances']],
  ['deposits_asset', ['Deposits (Asset)', 'Securities & Deposits (Asset)']],
  ['suspense', ['Suspense Account', 'Suspense A/c', 'Suspense']],
  ['sales_accounts', ['Sales Accounts', 'Sales Account', 'Sale', 'Sales']],
  ['direct_income', ['Direct Income', 'Direct Incomes', 'Income (Direct)', 'Income (Direct/Opr.)']],
  ['indirect_income', ['Indirect Income', 'Indirect Incomes', 'Income (Indirect)']],
  ['purchase_accounts', ['Purchase Accounts', 'Purchase Account', 'Purchase', 'Purchases']],
  ['direct_expenses', ['Direct Expenses', 'Expenses (Direct)', 'Expenses (Direct/Mfg.)']],
  ['indirect_expenses', ['Indirect Expenses', 'Expenses (Indirect)', 'Expenses (Indirect/Admn.)']],
];
const GROUP_BY_NAME = new Map(GROUPS.flatMap(([key, names]) => names.map((n) => [squash(n), key] as const)));

export const standardGroupOf = (name: string): ImportGroupKey | null => GROUP_BY_NAME.get(squash(name)) ?? null;

/** Tally's two primary groups the app has no counterpart for: created as groups of their own. */
const EXTRA_PRIMARY: Record<string, LedgerNature> = { [squash('Branch / Divisions')]: 'liability', [squash('Misc. Expenses (ASSET)')]: 'asset' };
export const extraPrimaryNature = (name: string): LedgerNature | null => EXTRA_PRIMARY[squash(name)] ?? null;

const TYPES: Array<[ImportVoucherType, string[]]> = [
  ['journal', ['Journal', 'Jrnl', 'JV', 'Journal Voucher', 'Payroll']],
  ['payment', ['Payment', 'Pymt', 'Payt', 'Payment Voucher']],
  ['receipt', ['Receipt', 'Rcpt', 'Receipt Voucher']],
  ['contra', ['Contra', 'Cntr']],
  ['sales', ['Sales', 'Sale', 'Sales Invoice', 'Tax Invoice']],
  ['purchase', ['Purchase', 'Purc', 'Purchase Bill', 'Purchase Invoice']],
  ['debit_note', ['Debit Note', 'Dr. Note', 'Purchase Return', 'PrRt', 'DN']],
  ['credit_note', ['Credit Note', 'Cr. Note', 'Sales Return', 'Sale Return', 'SlRt', 'CN']],
];
const TYPE_BY_NAME = new Map(TYPES.flatMap(([type, names]) => names.map((n) => [squash(n), type] as const)));
export const standardVoucherTypeOf = (name: string): ImportVoucherType | null => TYPE_BY_NAME.get(squash(name)) ?? null;

/** Tally types that never reach the accounts. */
const NOT_ACCOUNTING = new Set(
  ['Sales Order', 'Purchase Order', 'Delivery Note', 'Receipt Note', 'Rejections In', 'Rejections Out', 'Memorandum', 'Reversing Journal', 'Job Work In Order', 'Job Work Out Order', 'Material In', 'Material Out', 'Attendance'].map(squash),
);
export const isNotAccountingType = (name: string): boolean => NOT_ACCOUNTING.has(squash(name));
export const isStockCountType = (name: string): boolean => squash(name) === 'physicalstock';
export const isStockJournalType = (name: string): boolean => squash(name) === 'stockjournal' || squash(name) === 'manufacturingjournal';
