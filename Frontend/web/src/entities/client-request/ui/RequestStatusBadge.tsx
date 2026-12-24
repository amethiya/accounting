import type { ClientRequestStatus } from '@books/shared';

import { enumLabel, useRequestsTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipSize, StatusChipTone } from '../../../shared/ui/index.js';

const TONE: Record<ClientRequestStatus, StatusChipTone> = { open: 'info', resolved: 'success', cancelled: 'neutral' };

/** `open`, `resolved` or `cancelled` as a status chip (the word is always there, never colour alone). */
export function RequestStatusBadge({ status, size }: { status: ClientRequestStatus; size?: StatusChipSize }) {
  const { t } = useRequestsTranslation();
  return (
    <StatusChip tone={TONE[status]} {...(size ? { size } : {})}>
      {enumLabel(t, 'clientRequestStatus', status)}
    </StatusChip>
  );
}
