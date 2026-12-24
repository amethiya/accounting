import type { RequestsT } from '../../../shared/i18n/index.js';

/** The document-request quick picks (T-1812 D2). Wording lives in `requests:quickPick.*`; never a pick for passwords or credentials. */
export const QUICK_PICKS = ['bankStatement', 'purchaseBills', 'salesInvoices', 'expenseReceipts', 'loanStatement', 'cashBook', 'other'] as const;
export type QuickPick = (typeof QUICK_PICKS)[number];

/** "Bank statement — Sep 2026". `other` gives an empty title for the user to write. */
export function quickPickTitle(t: RequestsT, pick: QuickPick, period: string): string {
  if (pick === 'other') return '';
  const base = t(`requests:quickPick.${pick}`);
  const label = period.trim();
  return label === '' ? base : `${base} — ${label}`;
}
