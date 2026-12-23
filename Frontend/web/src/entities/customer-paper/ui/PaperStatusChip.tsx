import type { PortalUploadStatus } from '@books/shared';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipTone } from '../../../shared/ui/index.js';

const TONE: Record<PortalUploadStatus, StatusChipTone> = { new: 'info', done: 'success', resend: 'warning' };

/** The same three states, worded for who is looking: the customer has "sent" what the accountant finds "new". */
export function PaperStatusChip({ status, side }: { status: PortalUploadStatus; side: 'customer' | 'accountant' }) {
  const { t } = useAppTranslation('portal');
  return <StatusChip tone={TONE[status]}>{t(`status.${side}.${status}`)}</StatusChip>;
}
