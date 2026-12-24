import type { ExpenseStatus, ReviewHeadView } from '@books/shared';

import { enumLabel, useExpensesTranslation } from '../../../shared/i18n/index.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipSize } from '../../../shared/ui/index.js';
import { expenseDisplayStatus } from '../model/displayStatus.js';

/** Draft, Pending review, Returned, Posted, Cancelled or Discarded: the word plus a tone, never colour alone. */
export function ExpenseStatusChip({ status, review, size }: { status: ExpenseStatus; review: Pick<ReviewHeadView, 'state'> | null; size?: StatusChipSize }) {
  const { t } = useExpensesTranslation();
  const shown = expenseDisplayStatus(status, review);
  return (
    <StatusChip tone={statusTone('expense', shown)} {...(size ? { size } : {})}>
      {enumLabel(t, 'expenseStatus', shown)}
    </StatusChip>
  );
}
