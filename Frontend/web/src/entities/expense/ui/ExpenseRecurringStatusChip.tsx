import type { RecurringPauseReason, RecurringStatus } from '@books/shared';

import { enumLabel, useExpensesTranslation } from '../../../shared/i18n/index.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import { StatusChip } from '../../../shared/ui/index.js';

/** The profile's status, with the reason written under it while it is paused (T-1513 D2). */
export function ExpenseRecurringStatusChip({
  status,
  pausedReason,
  showReason = true,
}: {
  status: RecurringStatus;
  pausedReason: RecurringPauseReason | null;
  showReason?: boolean;
}) {
  const { t } = useExpensesTranslation();
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <StatusChip tone={statusTone('recurring', status)}>{enumLabel(t, 'recurringStatus', status)}</StatusChip>
      {showReason && status === 'paused' && pausedReason ? <span className="text-xs text-text-muted">{t(`expenses:recurring.pauseReason.${pausedReason}`)}</span> : null}
    </span>
  );
}
