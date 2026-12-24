import type { StatementTxnResponse } from '@books/shared';

import { enumLabel, useStatementTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';

/** Purchase / Sales, with "(changed)" when the user overrode the direction default. */
export function SideBadge({ txn }: { txn: Pick<StatementTxnResponse, 'side' | 'sideSource'> }) {
  const { t } = useStatementTranslation();
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <StatusChip tone={txn.side === 'purchase' ? 'neutral' : 'info'} dot={false}>{enumLabel(t, 'statementSide', txn.side)}</StatusChip>
      {txn.sideSource === 'user' ? <span className="text-xs text-text-muted">{t('statement:txns.side.changed')}</span> : null}
    </span>
  );
}
