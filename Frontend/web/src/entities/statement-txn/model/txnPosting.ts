import type { StatementTxnResponse } from '@books/shared';

/** A row is posted once it carries a posting time. A contra row has no `voucher` in the list response, so the time is the reliable signal. */
export function isTxnPosted(txn: Pick<StatementTxnResponse, 'postedAt'>): boolean {
  return txn.postedAt !== null;
}

export type TxnReviewState = 'posted' | 'assigned' | 'unassigned';

/** Posted wins over assigned: a posted row is always assigned. */
export function txnReviewState(txn: Pick<StatementTxnResponse, 'postedAt' | 'assignedParty'>): TxnReviewState {
  return isTxnPosted(txn) ? 'posted' : txn.assignedParty ? 'assigned' : 'unassigned';
}
