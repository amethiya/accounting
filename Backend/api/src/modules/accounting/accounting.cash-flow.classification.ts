import type { SystemGroupKey } from '../../db/seeds/masters-defaults.js';

/**
 * T-1705 D1/D2: the ONE place that maps a Masters system group to a cash-flow section. Built on big decision #48
 * (Q-RPT-03 A, status built-on-recommendation). No other file names a group key for the cash flow.
 *
 *  - Q-RPT-03 B (Bank OD / CC counts as financing, not cash): change `bank_od_cc` to 'financing'.
 *  - Q-RPT-03 C (the PO's own mapping): edit the table below, or replace it with a per-company lookup here.
 *
 * `SystemGroupKey` is the typed key, so a new system group fails typecheck until it is classified. The declaration
 * order is the display order of the lines inside a section (D9).
 */
export type CashFlowBucket = 'cash' | 'operating' | 'investing' | 'financing' | 'profit_and_loss';

export const CASH_FLOW_CLASSIFICATION: Record<SystemGroupKey, CashFlowBucket> = {
  // Cash and cash equivalents. OD / CC is a credit balance, so it counts as negative cash.
  cash_in_hand: 'cash',
  bank_accounts: 'cash',
  bank_od_cc: 'cash',
  // Operating (working capital).
  stock_in_hand: 'operating',
  sundry_debtors: 'operating',
  current_assets: 'operating',
  loans_advances_asset: 'operating',
  deposits_asset: 'operating',
  sundry_creditors: 'operating',
  duties_taxes: 'operating',
  current_liabilities: 'operating',
  provisions: 'operating',
  suspense: 'operating',
  // Investing.
  fixed_assets: 'investing',
  investments: 'investing',
  // Financing.
  capital_account: 'financing',
  reserves_surplus: 'financing',
  loans_liability: 'financing',
  secured_loans: 'financing',
  unsecured_loans: 'financing',
  // Inside net profit.
  sales_accounts: 'profit_and_loss',
  direct_income: 'profit_and_loss',
  indirect_income: 'profit_and_loss',
  purchase_accounts: 'profit_and_loss',
  direct_expenses: 'profit_and_loss',
  indirect_expenses: 'profit_and_loss',
};

/** A ledger whose group chain has no system key (a user-created primary group) falls back by nature (D3). */
export const CASH_FLOW_USER_GROUP_FALLBACK: Record<'asset' | 'liability', CashFlowBucket> = {
  asset: 'operating',
  liability: 'operating',
};

export const CASH_FLOW_CLASSIFICATION_VERSION = 'Q-RPT-03-A';

/** Display position of a system group inside its section (declaration order above). */
export const CASH_FLOW_GROUP_ORDER: readonly string[] = Object.keys(CASH_FLOW_CLASSIFICATION);
