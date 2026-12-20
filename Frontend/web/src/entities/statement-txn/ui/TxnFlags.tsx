import type { StatementTxnResponse } from '@books/shared';
import { AlertTriangle, Copy, EqualNot } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { enumLabel, useStatementTranslation } from '../../../shared/i18n/index.js';
import type { TxnFlag } from '../../../shared/lib/statement-format.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipTone } from '../../../shared/ui/index.js';
import { txnFlags } from '../model/txnFlags.js';

const FLAG_STYLE: Record<TxnFlag, { icon: LucideIcon; tone: StatusChipTone }> = {
  low_confidence: { icon: AlertTriangle, tone: 'warning' },
  balance_mismatch: { icon: EqualNot, tone: 'warning' },
  duplicate: { icon: Copy, tone: 'info' },
};

/** Each flag is an icon plus its name in words, so no flag is ever carried by colour alone. */
export function TxnFlags({ txn }: { txn: StatementTxnResponse }) {
  const { t } = useStatementTranslation();
  const flags = txnFlags(txn);
  if (flags.length === 0) {
    return null;
  }
  return (
    <ul className="flex flex-wrap items-start gap-1" aria-label={t('statement:txns.flags.label')}>
      {flags.map((flag) => {
        const { icon: Icon, tone } = FLAG_STYLE[flag];
        return (
          <li key={flag}>
            <StatusChip tone={tone} dot={false} title={enumLabel(t, 'statementTxnFlag', flag)}>
              <Icon aria-hidden="true" className="h-3 w-3 shrink-0" />
              {enumLabel(t, 'statementTxnFlag', flag)}
            </StatusChip>
          </li>
        );
      })}
    </ul>
  );
}
