/**
 * Q-RPT-01 A: holding all of these keys is what lets a caller see profit figures (HANDOFF 5.3).
 * Operator and Article lack `reports.export`. The API checks them in the ledger statement, ledger
 * balances and trial balance handlers; the web portal checks the same set before it offers those
 * screens, so a role never sees an entry that would answer 403.
 */
export const PROFIT_FIGURE_KEYS: readonly string[] = ['reports.export', 'accounting.view'];

/** What the Ledgers list, ledger statement, trial balance and cash card need: the route key plus the profit keys. */
export const PROFIT_VIEW_KEYS: readonly string[] = ['reports.view', ...PROFIT_FIGURE_KEYS];
