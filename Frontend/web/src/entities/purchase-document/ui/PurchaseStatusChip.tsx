import type { PurchaseDocStatus, ReviewHeadView } from '@books/shared';

import { enumLabel, usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipSize } from '../../../shared/ui/index.js';
import { purchaseDisplayStatus } from '../model/displayStatus.js';

/** Draft, Pending review, Returned, Posted, Issued, Cancelled or Discarded: the word plus a tone, never colour alone. */
export function PurchaseStatusChip({
  status,
  review,
  size,
}: {
  status: PurchaseDocStatus;
  review: Pick<ReviewHeadView, 'state'> | null;
  size?: StatusChipSize;
}) {
  const { t } = usePurchaseTranslation();
  const shown = purchaseDisplayStatus(status, review);
  return (
    <StatusChip tone={statusTone('purchase', shown)} {...(size ? { size } : {})}>
      {enumLabel(t, 'purchaseDocStatus', shown)}
    </StatusChip>
  );
}
