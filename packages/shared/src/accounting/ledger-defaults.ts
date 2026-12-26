/**
 * Ledger defaults (T-1301 D7): a registry of logical ledger keys that modules
 * resolve to the company's actual ledger through
 * `accountingService.resolveLedgerDefaults`. A missing key is provisioned lazily
 * (adopt an existing active ledger with exactly that name inside the expected
 * group, else create it as a system ledger, else 409 on a name clash in another
 * group). M6 (T-1401) adds the purchase, input-tax and RCM payable keys.
 */
export interface LedgerDefaultDef {
  key: string;
  /** `system_key` of the ledger group the ledger belongs under. */
  groupKey: string;
  name: string;
  /** Created on first use only, never for every new company (year-end transfer, a specialist feature's ledger). */
  onDemand?: boolean;
  /** Marks the created ledger as a non-cash expense (depreciation). */
  isNonCashExpense?: boolean;
}

export const LEDGER_DEFAULT_KEYS = [
  { key: 'sales', groupKey: 'sales_accounts', name: 'Sales' },
  { key: 'output_cgst', groupKey: 'duties_taxes', name: 'Output CGST' },
  { key: 'output_sgst', groupKey: 'duties_taxes', name: 'Output SGST' },
  { key: 'output_igst', groupKey: 'duties_taxes', name: 'Output IGST' },
  { key: 'output_cess', groupKey: 'duties_taxes', name: 'Output Cess' },
  // T-1401 D11 (M6): the purchase ledger adopts the seeded "Purchase" base ledger; input and RCM ledgers are created on first use.
  { key: 'purchase', groupKey: 'purchase_accounts', name: 'Purchase' },
  { key: 'input_cgst', groupKey: 'duties_taxes', name: 'Input CGST' },
  { key: 'input_sgst', groupKey: 'duties_taxes', name: 'Input SGST' },
  { key: 'input_igst', groupKey: 'duties_taxes', name: 'Input IGST' },
  { key: 'input_cess', groupKey: 'duties_taxes', name: 'Input Cess' },
  { key: 'rcm_cgst_payable', groupKey: 'duties_taxes', name: 'RCM CGST Payable' },
  { key: 'rcm_sgst_payable', groupKey: 'duties_taxes', name: 'RCM SGST Payable' },
  { key: 'rcm_igst_payable', groupKey: 'duties_taxes', name: 'RCM IGST Payable' },
  { key: 'rcm_cess_payable', groupKey: 'duties_taxes', name: 'RCM Cess Payable' },
  // T-1909: the cash left to pay after the monthly GST set-off; the challan payment clears it.
  { key: 'gst_cash_payable', groupKey: 'duties_taxes', name: 'GST Payable' },
  // T-2001 D4: used by the year-end profit transfer only, so they do not clutter a new company's chart of accounts.
  { key: 'pnl_appropriation', groupKey: 'reserves_surplus', name: 'Profit & Loss Appropriation A/c', onDemand: true },
  { key: 'pnl_surplus', groupKey: 'reserves_surplus', name: 'Surplus in Profit & Loss', onDemand: true },
  // Fixed assets
  { key: 'depreciation', groupKey: 'indirect_expenses', name: 'Depreciation', onDemand: true, isNonCashExpense: true },
  { key: 'accumulated_depreciation', groupKey: 'fixed_assets', name: 'Accumulated Depreciation', onDemand: true },
  { key: 'asset_sale_gain', groupKey: 'indirect_income', name: 'Profit on Sale of Assets', onDemand: true },
  { key: 'asset_sale_loss', groupKey: 'indirect_expenses', name: 'Loss on Sale of Assets', onDemand: true },
  // Loans
  { key: 'loan_interest', groupKey: 'indirect_expenses', name: 'Interest on Loans', onDemand: true },
  { key: 'loan_charges', groupKey: 'indirect_expenses', name: 'Loan Charges', onDemand: true },
  // T-4901 (M13): tax deducted from suppliers and collected from customers, owed to the government until the challan is paid.
  { key: 'tds_payable', groupKey: 'duties_taxes', name: 'TDS Payable' },
  { key: 'tcs_payable', groupKey: 'duties_taxes', name: 'TCS Payable' },
  { key: 'tds_interest', groupKey: 'indirect_expenses', name: 'Interest and Late Fees on TDS/TCS' },
  // T-5502: tax customers held back before paying us, claimed in the company's own return. T-5503: small balances written off.
  { key: 'tds_receivable', groupKey: 'loans_advances_asset', name: 'TDS Receivable', onDemand: true },
  // T-6704: GST paid on money received before the invoice, until the invoice takes it over.
  { key: 'gst_on_advances', groupKey: 'loans_advances_asset', name: 'GST on Advances Received', onDemand: true },
  { key: 'discount_allowed', groupKey: 'indirect_expenses', name: 'Discount Allowed', onDemand: true },
  { key: 'discount_received', groupKey: 'indirect_income', name: 'Discount Received', onDemand: true },
  // Payroll
  { key: 'salary_expense', groupKey: 'indirect_expenses', name: 'Salaries and Wages', onDemand: true },
  { key: 'salary_contributions', groupKey: 'indirect_expenses', name: 'Employer PF and ESI', onDemand: true },
  { key: 'salary_payable', groupKey: 'current_liabilities', name: 'Salaries Payable', onDemand: true },
  { key: 'pf_payable', groupKey: 'current_liabilities', name: 'PF Payable', onDemand: true },
  { key: 'esi_payable', groupKey: 'current_liabilities', name: 'ESI Payable', onDemand: true },
  { key: 'professional_tax_payable', groupKey: 'duties_taxes', name: 'Professional Tax Payable', onDemand: true },
  { key: 'salary_tax_payable', groupKey: 'duties_taxes', name: 'Income Tax on Salaries Payable', onDemand: true },
  { key: 'salary_advances', groupKey: 'loans_advances_asset', name: 'Salary Advances', onDemand: true },
  // Shop billing
  { key: 'cash_difference', groupKey: 'indirect_expenses', name: 'Cash Short and Excess', onDemand: true },
  // Foreign currency
  { key: 'fx_realised', groupKey: 'indirect_income', name: 'Exchange Gain and Loss', onDemand: true },
  { key: 'fx_unrealised', groupKey: 'indirect_income', name: 'Unrealised Exchange Gain and Loss', onDemand: true },
  { key: 'fx_bank_charges', groupKey: 'indirect_expenses', name: 'Bank Charges', onDemand: true },
  // Shares
  { key: 'shares_investment', groupKey: 'investments', name: 'Investment in Shares', onDemand: true },
  { key: 'shares_trading', groupKey: 'current_assets', name: 'Shares Held for Trading', onDemand: true },
  { key: 'shares_gain_short', groupKey: 'indirect_income', name: 'Short-term Gain on Shares', onDemand: true },
  { key: 'shares_gain_long', groupKey: 'indirect_income', name: 'Long-term Gain on Shares', onDemand: true },
  { key: 'shares_trading_result', groupKey: 'direct_income', name: 'Share Trading Profit and Loss', onDemand: true },
  { key: 'shares_intraday_result', groupKey: 'direct_income', name: 'Intraday Share Profit and Loss', onDemand: true },
  { key: 'shares_stt', groupKey: 'indirect_expenses', name: 'Securities Transaction Tax', onDemand: true },
  { key: 'dividend_income', groupKey: 'indirect_income', name: 'Dividend Income', onDemand: true },
  // Market yard: goods sold for others, between the buyer's bill and the seller's bill.
  { key: 'yard_goods', groupKey: 'current_liabilities', name: 'Market Yard Goods', onDemand: true },
] as const satisfies readonly LedgerDefaultDef[];

export type LedgerDefaultKey = (typeof LEDGER_DEFAULT_KEYS)[number]['key'];

export function findLedgerDefault(key: string): LedgerDefaultDef | undefined {
  return LEDGER_DEFAULT_KEYS.find((d) => d.key === key);
}
