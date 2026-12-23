import type { PartnerStatus } from '@books/shared';

import { useAppTranslation } from '../../shared/i18n/index.js';
import { StatusChip } from '../../shared/ui/index.js';

const TONE = { active: 'success', suspended: 'warning', closed: 'neutral' } as const;

export function PartnerStatusChip({ status }: { status: PartnerStatus }) {
  const { t } = useAppTranslation('partners');
  return <StatusChip tone={TONE[status]}>{t(`status.${status}`)}</StatusChip>;
}
