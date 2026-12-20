import type { StatementTxnResponse } from '@books/shared';

import type { TxnFlag } from '../../../shared/lib/statement-format.js';

/** The flags a row carries, in display order. */
export function txnFlags(txn: Pick<StatementTxnResponse, 'lowConfidence' | 'balanceMismatch' | 'duplicateOf'>): TxnFlag[] {
  const flags: TxnFlag[] = [];
  if (txn.lowConfidence) flags.push('low_confidence');
  if (txn.balanceMismatch) flags.push('balance_mismatch');
  if (txn.duplicateOf) flags.push('duplicate');
  return flags;
}
