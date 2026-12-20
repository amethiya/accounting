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
export declare const SYSTEM_GROUP_KEYS: readonly ["capital_account", "loans_liability", "current_liabilities", "fixed_assets", "investments", "current_assets", "suspense", "sales_accounts", "direct_income", "indirect_income", "purchase_accounts", "direct_expenses", "indirect_expenses", "reserves_surplus", "secured_loans", "unsecured_loans", "bank_od_cc", "sundry_creditors", "duties_taxes", "provisions", "stock_in_hand", "sundry_debtors", "cash_in_hand", "bank_accounts", "loans_advances_asset", "deposits_asset"];
export type SystemGroupKey = (typeof SYSTEM_GROUP_KEYS)[number];
export interface LedgerGroupSeed {
    name: string;
    systemKey: SystemGroupKey;
    nature: LedgerNature;
    /** `null` for a primary group. */
    parentName: string | null;
}
/** 13 primary groups (parent_id = null) + 13 sub-groups = 26 total (T-0301 AC 6). */
export declare const LEDGER_GROUP_DEFAULTS: LedgerGroupSeed[];
export interface BaseLedgerSeed {
    name: string;
    groupName: string;
}
/** 4 base ledgers. The 25 expense-category ledgers are generated from `EXPENSE_CATEGORY_DEFAULTS` below, under `Indirect Expenses`. */
export declare const BASE_LEDGER_DEFAULTS: BaseLedgerSeed[];
export interface TaxRateSeed {
    name: string;
    rate: string;
}
/** 10 notified GST slabs, stored as editable data (HANDOFF §9.5 — never hard-coded). */
export declare const TAX_RATE_DEFAULTS: TaxRateSeed[];
/**
 * 25 expense categories (2026-08-26 product-owner decision, open question
 * #16). Each gets one auto-created ledger of the same name under `Indirect
 * Expenses` — without that, a category can't post to anything and the
 * "editable from day one" decision would not actually be usable on day one.
 */
export declare const EXPENSE_CATEGORY_DEFAULTS: string[];
