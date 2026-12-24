/**
 * T-0301 — the default chart of accounts, tax-rate table and expense
 * category list every company is provisioned with on creation.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * PROVISIONAL — open question #33. The PRD specifies no default chart of
 * accounts, and HANDOFF §9.9 forbids inventing accounting rules. What
 * follows is the standard Indian/Tally primary-group structure, offered as
 * a recommendation and marked `is_system = true` on every row. It needs
 * product-owner confirmation before this seed is treated as final — kept in
 * one file, exactly like `permission-matrix.ts`, so reconciling it later is
 * a contained change.
 * ─────────────────────────────────────────────────────────────────────────
 *
 * `Suspense Account` (a primary group under `ledgerNature: 'asset'`) is
 * included deliberately: Phase 4's statement engine needs a landing group
 * for entries a CA has not yet classified. That is a judgement call, not
 * received convention — flagged under the same open question.
 *
 * GST duty ledgers (Output/Input CGST, SGST, IGST, Cess) are deliberately
 * NOT seeded here — Phase 5 owns them.
 */

export type LedgerNature = 'asset' | 'liability' | 'income' | 'expense';

/** Stable identity of a system group (T-0801 D11). Never derive logic from `name`: users may rename it. */
export const SYSTEM_GROUP_KEYS = [
  'capital_account', 'loans_liability', 'current_liabilities', 'fixed_assets', 'investments', 'current_assets', 'suspense',
  'sales_accounts', 'direct_income', 'indirect_income', 'purchase_accounts', 'direct_expenses', 'indirect_expenses',
  'reserves_surplus', 'secured_loans', 'unsecured_loans', 'bank_od_cc', 'sundry_creditors', 'duties_taxes', 'provisions',
  'stock_in_hand', 'sundry_debtors', 'cash_in_hand', 'bank_accounts', 'loans_advances_asset', 'deposits_asset',
] as const;
export type SystemGroupKey = (typeof SYSTEM_GROUP_KEYS)[number];

export interface LedgerGroupSeed {
  name: string;
  systemKey: SystemGroupKey;
  nature: LedgerNature;
  /** `null` for a primary group. */
  parentName: string | null;
}

/** 13 primary groups (parent_id = null) + 13 sub-groups = 26 total (T-0301 AC 6). */
export const LEDGER_GROUP_DEFAULTS: LedgerGroupSeed[] = [
  // -------------------------------------------------------- primary groups
  { name: 'Capital Account', nature: 'liability', parentName: null, systemKey: 'capital_account' },
  { name: 'Loans (Liability)', nature: 'liability', parentName: null, systemKey: 'loans_liability' },
  { name: 'Current Liabilities', nature: 'liability', parentName: null, systemKey: 'current_liabilities' },
  { name: 'Fixed Assets', nature: 'asset', parentName: null, systemKey: 'fixed_assets' },
  { name: 'Investments', nature: 'asset', parentName: null, systemKey: 'investments' },
  { name: 'Current Assets', nature: 'asset', parentName: null, systemKey: 'current_assets' },
  /** Judgement call, not received convention — see the module doc comment above. */
  { name: 'Suspense Account', nature: 'asset', parentName: null, systemKey: 'suspense' },
  { name: 'Sales Accounts', nature: 'income', parentName: null, systemKey: 'sales_accounts' },
  { name: 'Direct Income', nature: 'income', parentName: null, systemKey: 'direct_income' },
  { name: 'Indirect Income', nature: 'income', parentName: null, systemKey: 'indirect_income' },
  { name: 'Purchase Accounts', nature: 'expense', parentName: null, systemKey: 'purchase_accounts' },
  { name: 'Direct Expenses', nature: 'expense', parentName: null, systemKey: 'direct_expenses' },
  { name: 'Indirect Expenses', nature: 'expense', parentName: null, systemKey: 'indirect_expenses' },
  // ------------------------------------------------------------ sub-groups
  { name: 'Reserves & Surplus', nature: 'liability', parentName: 'Capital Account', systemKey: 'reserves_surplus' },
  { name: 'Secured Loans', nature: 'liability', parentName: 'Loans (Liability)', systemKey: 'secured_loans' },
  { name: 'Unsecured Loans', nature: 'liability', parentName: 'Loans (Liability)', systemKey: 'unsecured_loans' },
  { name: 'Bank OD / CC Accounts', nature: 'liability', parentName: 'Loans (Liability)', systemKey: 'bank_od_cc' },
  { name: 'Sundry Creditors', nature: 'liability', parentName: 'Current Liabilities', systemKey: 'sundry_creditors' },
  { name: 'Duties & Taxes', nature: 'liability', parentName: 'Current Liabilities', systemKey: 'duties_taxes' },
  { name: 'Provisions', nature: 'liability', parentName: 'Current Liabilities', systemKey: 'provisions' },
  { name: 'Stock-in-Hand', nature: 'asset', parentName: 'Current Assets', systemKey: 'stock_in_hand' },
  { name: 'Sundry Debtors', nature: 'asset', parentName: 'Current Assets', systemKey: 'sundry_debtors' },
  { name: 'Cash-in-Hand', nature: 'asset', parentName: 'Current Assets', systemKey: 'cash_in_hand' },
  { name: 'Bank Accounts', nature: 'asset', parentName: 'Current Assets', systemKey: 'bank_accounts' },
  { name: 'Loans & Advances (Asset)', nature: 'asset', parentName: 'Current Assets', systemKey: 'loans_advances_asset' },
  { name: 'Deposits (Asset)', nature: 'asset', parentName: 'Current Assets', systemKey: 'deposits_asset' },
];

export interface BaseLedgerSeed {
  name: string;
  groupName: string;
}

/** 4 base ledgers. The 25 expense-category ledgers are generated from `EXPENSE_CATEGORY_DEFAULTS` below, under `Indirect Expenses`. */
export const BASE_LEDGER_DEFAULTS: BaseLedgerSeed[] = [
  { name: 'Cash', groupName: 'Cash-in-Hand' },
  { name: 'Sales', groupName: 'Sales Accounts' },
  { name: 'Purchase', groupName: 'Purchase Accounts' },
  { name: 'Round Off', groupName: 'Indirect Expenses' },
];

export interface TaxRateSeed {
  name: string;
  rate: string;
}

/** The GST rates in use, old and new (40% since 22 September 2025), stored as editable data (HANDOFF §9.5 — never hard-coded). */
export const TAX_RATE_DEFAULTS: TaxRateSeed[] = [
  { name: 'GST 0%', rate: '0' },
  { name: 'GST 0.1%', rate: '0.1' },
  { name: 'GST 0.25%', rate: '0.25' },
  { name: 'GST 1%', rate: '1' },
  { name: 'GST 1.5%', rate: '1.5' },
  { name: 'GST 3%', rate: '3' },
  { name: 'GST 5%', rate: '5' },
  { name: 'GST 12%', rate: '12' },
  { name: 'GST 18%', rate: '18' },
  { name: 'GST 28%', rate: '28' },
  { name: 'GST 40%', rate: '40' },
];

/**
 * 25 expense categories (2026-08-26 product-owner decision, open question
 * #16). Each gets one auto-created ledger of the same name under `Indirect
 * Expenses` — without that, a category can't post to anything and the
 * "editable from day one" decision would not actually be usable on day one.
 */
export const EXPENSE_CATEGORY_DEFAULTS: string[] = [
  'Rent',
  'Salaries & Wages',
  'Staff Welfare & Employee Benefits',
  'Travel & Conveyance',
  'Vehicle Running & Fuel',
  'Electricity & Water',
  'Telephone & Internet',
  'Printing & Stationery',
  'Postage & Courier',
  'Repairs & Maintenance',
  'Professional & Legal Fees',
  'Audit Fees',
  'Bank Charges',
  'Interest & Finance Charges',
  'Insurance',
  'Rates & Taxes',
  'Advertising & Marketing',
  'Software & IT Subscriptions',
  'Freight & Transport (Outward)',
  'Commission & Brokerage',
  'Packing Material',
  'Security & Housekeeping',
  'Training & Recruitment',
  'Donations & Contributions',
  'Miscellaneous Expenses',
];
