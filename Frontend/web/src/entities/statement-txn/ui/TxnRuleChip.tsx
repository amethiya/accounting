import type { StatementTxnResponse } from '@books/shared';
import { Repeat } from 'lucide-react';

import { useStatementTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';

/** Says that a bank rule chose where this line goes, and which words it found (T-5501). */
export function TxnRuleChip({ txn }: { txn: StatementTxnResponse }) {
  const { t } = useStatementTranslation();
  if (!txn.filledByRule) return null;
  return (
    <StatusChip tone="info" dot={false} title={t('statement:rules.filledTip')}>
      <Repeat aria-hidden="true" className="h-3 w-3 shrink-0" />
      {t('statement:rules.filledBy', { words: txn.filledByRule.matchText })}
    </StatusChip>
  );
}
