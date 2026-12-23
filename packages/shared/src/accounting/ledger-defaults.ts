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
  /** T-2001 D4: created on first use only, never when a company is provisioned. */
  lazy?: boolean;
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
  { key: 'pnl_appropriation', groupKey: 'reserves_surplus', name: 'Profit & Loss Appropriation A/c', lazy: true },
  { key: 'pnl_surplus', groupKey: 'reserves_surplus', name: 'Surplus in Profit & Loss', lazy: true },
] as const satisfies readonly LedgerDefaultDef[];

export type LedgerDefaultKey = (typeof LEDGER_DEFAULT_KEYS)[number]['key'];

export function findLedgerDefault(key: string): LedgerDefaultDef | undefined {
  return LEDGER_DEFAULT_KEYS.find((d) => d.key === key);
}
