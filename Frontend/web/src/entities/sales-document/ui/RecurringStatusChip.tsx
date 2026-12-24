import type { RecurringPauseReason, RecurringStatus } from '@books/shared';

import { enumLabel, useSalesTranslation } from '../../../shared/i18n/index.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import { StatusChip } from '../../../shared/ui/index.js';

/** The profile's status, with the reason written under it while it is paused (`manual`, `owner_no_access`, `generation_failed`). */
export function RecurringStatusChip({ status, pausedReason, showReason = true }: { status: RecurringStatus; pausedReason: RecurringPauseReason | null; showReason?: boolean }) {
  const { t } = useSalesTranslation();
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <StatusChip tone={statusTone('recurring', status)}>{enumLabel(t, 'recurringStatus', status)}</StatusChip>
      {showReason && status === 'paused' && pausedReason ? <span className="text-xs text-text-muted">{enumLabel(t, 'recurringPauseReason', pausedReason)}</span> : null}
    </span>
  );
}
