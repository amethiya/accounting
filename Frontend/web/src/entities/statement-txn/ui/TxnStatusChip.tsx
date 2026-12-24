import type { StatementTxnResponse } from '@books/shared';

import { useStatementTranslation } from '../../../shared/i18n/index.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import { StatusChip } from '../../../shared/ui/index.js';
import { txnReviewState } from '../model/txnPosting.js';

/** Posting and assignment status as a dot, a word and a tone (design system section 7). */
export function TxnStatusChip({ txn }: { txn: Pick<StatementTxnResponse, 'postedAt' | 'assignedParty'> }) {
  const { t } = useStatementTranslation();
  const state = txnReviewState(txn);
  return <StatusChip tone={statusTone('statementTxn', state)}>{t(`statement:txns.status.${state}`)}</StatusChip>;
}
