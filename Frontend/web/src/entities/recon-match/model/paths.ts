/** Where the Reconciliation screens live (T-1614 D1). */
export const BANKING_RECONCILIATION_PATH = "/banking/reconciliation";

export const reconAccountPath = (
  bankAccountId: string,
  query?: { asOf?: string | undefined; focus?: string | undefined },
): string => {
  const params = new URLSearchParams();
  if (query?.asOf) params.set("asOf", query.asOf);
  if (query?.focus) params.set("focus", query.focus);
  const qs = params.toString();
  return `${BANKING_RECONCILIATION_PATH}/${bankAccountId}${qs ? `?${qs}` : ""}`;
};

/**
 * The "undo the match first" link of a reconciled document or cheque: a document or cheque knows its bank LEDGER, not its bank account, so
 * the Reconciliation page resolves the ledger to its account and lands on the workspace with the match highlighted.
 */
export const reconMatchPath = (ledgerId: string, matchId: string): string =>
  `${BANKING_RECONCILIATION_PATH}?ledgerId=${ledgerId}&focus=${matchId}`;
