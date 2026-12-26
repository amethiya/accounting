import type { ReportKey } from '@books/shared';

import type { ReportAction, ReportCaller } from './reports.types.js';
import { PROFIT_FIGURE_KEYS, type PermissionKey } from '../../db/seeds/permission-matrix.js';

/**
 * T-1701 D3 - THE one place report access is decided (and the one place Q-RPT-01's answer lands). Each list is an
 * ALL-OF set. Nothing here grants anything: a role that holds none of these keys sees no reports. Sales User: sales and receivables rows only (they hold no other source key); Store User: stock rows only.
 */
type Row = { view: PermissionKey[]; export: PermissionKey[]; print: PermissionKey[] };

const rule = (source: PermissionKey): Row => ({
  view: ['reports.view', source],
  export: ['reports.export', source],
  print: ['reports.print', source],
});
const accounting = rule('accounting.view');
const sales = rule('sales.view');
const purchase = rule('purchase.view');
const expenses = rule('expenses.view');
const banking = rule('banking.view');
/**
 * Q-RPT-01 A (T-1701 fix): the profit-bearing reports additionally need `reports.export`. Data-Entry Operator and
 * Article/Intern hold `reports.view` but not `reports.export`, so they never see profit figures (HANDOFF 5.3).
 * The `/accounting/trial-balance` and ledger routes apply the same pair, so the two paths stay consistent.
 */
const profit: Row = {
  view: ['reports.view', ...PROFIT_FIGURE_KEYS],
  export: ['reports.export', 'accounting.view'],
  print: ['reports.print', ...PROFIT_FIGURE_KEYS],
};
const stock: Row = { view: ['inventory.view'], export: ['inventory.export'], print: ['inventory.print'] };
const stockValuation: Row = {
  view: ['inventory.view', 'accounting.view'],
  export: ['inventory.export', 'accounting.view'],
  print: ['inventory.print', 'accounting.view'],
};
/** These are side-dependent: the base set is only the reports key; the side key is added per request. */
const dueDates: Row = { view: ['reports.view'], export: ['reports.export'], print: ['reports.print'] };

export const REPORT_ACCESS: Record<ReportKey, Row> = {
  day_book: accounting,
  journal_register: accounting,
  cash_book: accounting,
  bank_book: accounting,
  ledger_statement: profit,
  ledger_balances: profit,
  trial_balance: profit,
  profit_and_loss: profit,
  balance_sheet: profit,
  balance_sheet_ca: profit,
  cash_flow: profit,
  fund_flow: profit,
  party_statement: profit,
  balance_confirmation: profit,
  sales_register: sales,
  sales_returns_register: sales,
  item_wise_sales: sales,
  customer_summary: sales,
  quotation_register: sales,
  agent_summary: sales,
  agent_sales: sales,
  receivables: sales,
  purchase_register: purchase,
  purchase_returns_register: purchase,
  item_wise_purchases: purchase,
  supplier_summary: purchase,
  payables: purchase,
  expense_register: expenses,
  expense_category_summary: expenses,
  due_dates: dueDates,
  // T-6703: customers' side needs sales, suppliers' side purchases, exactly as the due-date list.
  late_payment_interest: dueDates,
  stock_summary: stock,
  godown_stock: stock,
  stock_movement: stock,
  low_stock: stock,
  stock_speed: stock,
  stock_valuation: stockValuation,
  brs: banking,
  cheque_register: banking,
  statement_category_summary: rule('statement.view'),
  interest_charges_summary: profit,
  // T-6705: tax on what was bought follows purchases; what was paid is a ledger, so it follows accounting.
  rcm_register: purchase,
  itc_register: purchase,
  gst_payment_register: accounting,
};

const DUE_DATES_SIDE_KEY = { receivable: 'sales.view', payable: 'purchase.view' } as const satisfies Record<string, PermissionKey>;

const SIDED: readonly ReportKey[] = ['due_dates', 'late_payment_interest'];

/** The per-request extra key of a side-dependent report, else nothing. */
function extraKeys(key: ReportKey, params?: { side?: string }): PermissionKey[] {
  if (!SIDED.includes(key)) return [];
  const side = params?.side;
  return side === 'receivable' || side === 'payable' ? [DUE_DATES_SIDE_KEY[side]] : [];
}

/** Fail-closed: an unknown key or an empty held set has no row to satisfy, so the answer is false. */
export function missingKey(caller: ReportCaller, key: ReportKey, action: ReportAction, params?: { side?: string }): PermissionKey | null {
  const row = REPORT_ACCESS[key] as Row | undefined;
  if (!row) return 'reports.view';
  for (const needed of [...row[action], ...extraKeys(key, params)]) {
    if (!caller.permissions.has(needed)) return needed;
  }
  // Without a side, such a report needs at least one side's key.
  if (SIDED.includes(key) && !params?.side && !caller.permissions.has('sales.view') && !caller.permissions.has('purchase.view')) {
    return 'sales.view';
  }
  return null;
}

/** The only check helper (D3). */
export function canAccess(caller: ReportCaller, key: ReportKey, action: ReportAction, params?: { side?: string }): boolean {
  return missingKey(caller, key, action, params) === null;
}
