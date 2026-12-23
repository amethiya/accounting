import type { SignOffStatus } from '@books/shared';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipTone } from '../../../shared/ui/index.js';

const TONE: Record<SignOffStatus, StatusChipTone> = { waiting: 'info', approved: 'success', changes_asked: 'warning', cancelled: 'neutral', outdated: 'danger' };

export function SignOffStatusChip({ status }: { status: SignOffStatus }) {
  const { t } = useAppTranslation('signOff');
  return <StatusChip tone={TONE[status]}>{t(`status.${status}`)}</StatusChip>;
}
