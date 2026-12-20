import type { ClientRequestSide, ClientRequestStatus } from '@books/shared';

import { enumLabel, useRequestsTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipSize } from '../../../shared/ui/index.js';
import { useRequestSide } from '../model/side.js';

/**
 * Whose turn it is, worded from the viewer's side ("You" or "Your accountant" for a client; "Client" or "Your firm" for
 * the practice). Highlighted when it is the viewer's own turn. Shows nothing for a request that is no longer open.
 */
export function WaitingOnChip({ waitingOn, status, size }: { waitingOn: ClientRequestSide; status: ClientRequestStatus; size?: StatusChipSize }) {
  const { t } = useRequestsTranslation();
  const side = useRequestSide();
  if (status !== 'open') return null;
  const mine = waitingOn === side;
  const name = side === 'client' ? 'clientRequestWaitingOnForClient' : 'clientRequestWaitingOnForPractice';
  return (
    <StatusChip tone={mine ? 'warning' : 'neutral'} {...(size ? { size } : {})}>
      <span className="sr-only">{t('requests:waitingOn.prefix')} </span>
      {enumLabel(t, name, waitingOn)}
    </StatusChip>
  );
}
