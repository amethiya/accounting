import type { ReviewHeadView, SalesDocStatus } from '@books/shared';

import { enumLabel, useSalesTranslation } from '../../../shared/i18n/index.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipSize } from '../../../shared/ui/index.js';
import { displayStatus } from '../model/displayStatus.js';

export function SalesStatusChip({
  status,
  review,
  size,
}: {
  status: SalesDocStatus;
  review: Pick<ReviewHeadView, 'state'> | null;
  size?: StatusChipSize;
}) {
  const { t } = useSalesTranslation();
  const shown = displayStatus(status, review);
  return (
    <StatusChip tone={statusTone('sales', shown)} {...(size ? { size } : {})}>
      {enumLabel(t, 'salesDocStatus', shown)}
    </StatusChip>
  );
}
