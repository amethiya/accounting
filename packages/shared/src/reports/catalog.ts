import { z } from 'zod';

/**
 * T-1701 - the report catalogue contract (D4). The key list is fixed; adding a key is additive. A key shows
 * up in the catalogue only once the backend has registered a definition for it. The web maps keys to routes.
 */
export const REPORT_GROUPS = ['books', 'financial', 'party', 'registers', 'inventory', 'banking', 'tax_filing'] as const;
export type ReportGroup = (typeof REPORT_GROUPS)[number];

/** Keys per group, in catalogue order (D4). */
export const REPORT_KEYS_BY_GROUP = {
  books: ['day_book', 'cash_book', 'bank_book', 'ledger_statement', 'ledger_balances', 'journal_register'],
  financial: ['trial_balance', 'profit_and_loss', 'balance_sheet', 'balance_sheet_ca', 'cash_flow', 'fund_flow'],
  party: ['party_statement', 'receivables', 'payables', 'due_dates', 'balance_confirmation', 'late_payment_interest'],
  registers: [
    'sales_register',
    'sales_returns_register',
    'item_wise_sales',
    'customer_summary',
    'quotation_register',
    'agent_summary',
    'agent_sales',
    'purchase_register',
    'purchase_returns_register',
    'item_wise_purchases',
    'supplier_summary',
    'expense_register',
    'expense_category_summary',
  ],
  inventory: ['stock_summary', 'godown_stock', 'stock_movement', 'stock_valuation', 'low_stock', 'stock_speed'],
  banking: ['brs', 'cheque_register', 'statement_category_summary'],
  tax_filing: ['interest_charges_summary', 'rcm_register', 'itc_register', 'gst_payment_register'],
} as const satisfies Record<ReportGroup, readonly string[]>;

export const REPORT_KEYS = [
  ...REPORT_KEYS_BY_GROUP.books,
  ...REPORT_KEYS_BY_GROUP.financial,
  ...REPORT_KEYS_BY_GROUP.party,
  ...REPORT_KEYS_BY_GROUP.registers,
  ...REPORT_KEYS_BY_GROUP.inventory,
  ...REPORT_KEYS_BY_GROUP.banking,
  ...REPORT_KEYS_BY_GROUP.tax_filing,
] as const;

export type ReportKey = (typeof REPORT_KEYS)[number];

export const reportKey = z.enum(REPORT_KEYS);
export const reportGroup = z.enum(REPORT_GROUPS);

export const REPORT_GROUP_OF: Record<ReportKey, ReportGroup> = Object.fromEntries(
  REPORT_GROUPS.flatMap((g) => REPORT_KEYS_BY_GROUP[g].map((k) => [k, g] as const)),
) as Record<ReportKey, ReportGroup>;

export function isReportKey(value: string): value is ReportKey {
  return (REPORT_KEYS as readonly string[]).includes(value);
}

export const reportCatalogItem = z.object({
  key: reportKey,
  group: reportGroup,
  canExport: z.boolean(),
  canPrint: z.boolean(),
  favourite: z.boolean(),
});
export type ReportCatalogItem = z.infer<typeof reportCatalogItem>;

export const reportCatalogResponse = z.object({
  groups: z.array(z.object({ group: reportGroup, items: z.array(reportCatalogItem) })),
  favourites: z.array(reportKey),
});
export type ReportCatalogResponse = z.infer<typeof reportCatalogResponse>;

export const reportKeyParams = z.object({ key: z.string().min(1).max(60) });
export type ReportKeyParams = z.infer<typeof reportKeyParams>;
