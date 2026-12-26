import { REPORT_GROUP_OF, isReportKey } from '@books/shared';
import type { ReportGroup, ReportKey } from '@books/shared';

/**
 * T-1721 D2 - where each report lives on the web. The server's catalogue says WHAT a user may open; this map
 * says WHERE it is. A key the catalogue returns that has no entry here is not shown (see `reportEntryFor`).
 * Titles and descriptions are `reports:items.<key>.title|description`. Later tickets (T-1722 onward) add one
 * line per report as its page lands; `stock: true` routes export and print through `/reports/stock/:key/...`.
 */
export interface ReportRegistryEntry {
  group: ReportGroup;
  path: string;
  stock?: boolean;
}

const entry = (key: ReportKey, path: string, stock = false): [ReportKey, ReportRegistryEntry] => [
  key,
  { group: REPORT_GROUP_OF[key], path, ...(stock ? { stock: true } : {}) },
];

export const REPORT_REGISTRY: Partial<Record<ReportKey, ReportRegistryEntry>> = Object.fromEntries([
  entry('day_book', '/accounting/day-book'),
  entry('ledger_statement', '/accounting/ledgers'),
  entry('ledger_balances', '/accounting/ledgers'),
  entry('trial_balance', '/accounting/trial-balance'),
  entry('cash_book', '/reports/cash-book'),
  entry('bank_book', '/reports/bank-book'),
  entry('journal_register', '/reports/journal-register'),
  entry('profit_and_loss', '/reports/profit-and-loss'),
  entry('balance_sheet', '/reports/balance-sheet'),
  entry('balance_sheet_ca', '/reports/balance-sheet-ca'),
  entry('cash_flow', '/reports/cash-flow'),
  entry('fund_flow', '/reports/fund-flow'),
  entry('sales_register', '/reports/sales-register'),
  entry('sales_returns_register', '/reports/sales-returns'),
  entry('item_wise_sales', '/reports/item-wise-sales'),
  entry('customer_summary', '/reports/customer-summary'),
  entry('agent_summary', '/reports/agent-summary'),
  entry('agent_sales', '/reports/agent-sales'),
  entry('quotation_register', '/reports/quotation-register'),
  entry('purchase_register', '/reports/purchase-register'),
  entry('purchase_returns_register', '/reports/purchase-returns'),
  entry('item_wise_purchases', '/reports/item-wise-purchases'),
  entry('supplier_summary', '/reports/supplier-summary'),
  entry('expense_register', '/reports/expense-register'),
  entry('expense_category_summary', '/reports/expense-category-summary'),
  // T-2012 D1: tax-filing support.
  entry('statement_category_summary', '/reports/statement-category-summary'),
  entry('interest_charges_summary', '/reports/interest-charges-summary'),
  entry('rcm_register', '/reports/rcm-register'),
  entry('itc_register', '/reports/itc-register'),
  entry('gst_payment_register', '/reports/gst-payment-register'),
  entry('late_payment_interest', '/reports/late-payment-interest'),
  entry('party_statement', '/reports/party-statement'),
  entry('balance_confirmation', '/reports/party-statement'),
  // T-1725 D1: payment tracking has its own section (Outstanding), one tab per report.
  entry('receivables', '/outstanding/receivables'),
  entry('payables', '/outstanding/payables'),
  entry('due_dates', '/outstanding/due-dates'),
  // T-1724 D1: the stock reports live in Inventory (a Store User has no Reports centre); all five export through the stock route.
  entry('stock_summary', '/inventory/stock', true),
  entry('godown_stock', '/inventory/stock?view=godown', true),
  entry('stock_movement', '/inventory/stock', true),
  entry('stock_valuation', '/inventory/reports/valuation', true),
  entry('low_stock', '/inventory/reports/low-stock', true),
  entry('stock_speed', '/inventory/reports/speed', true),
]);

const warned = new Set<string>();

/** The registry entry for a catalogue key, or `null` (with a one-time dev warning) when the web has no page for it yet. */
export function reportEntryFor(key: string): ReportRegistryEntry | null {
  const found = isReportKey(key) ? REPORT_REGISTRY[key] : undefined;
  if (!found && import.meta.env.DEV && !warned.has(key)) {
    warned.add(key);
    console.warn(`entities/report/registry: the catalogue returned "${key}" but the web has no route for it; it is hidden.`);
  }
  return found ?? null;
}

export function reportIsStock(key: string): boolean {
  return Boolean(isReportKey(key) && REPORT_REGISTRY[key]?.stock);
}

/** Where a computed stock row leads: the stock valuation report as on `asOf`, once that page is registered (T-1724); `null` until then. */
export function stockValuationHref(asOf: string): string | null {
  const found = REPORT_REGISTRY.stock_valuation;
  return found ? `${found.path}?asOf=${asOf}` : null;
}
