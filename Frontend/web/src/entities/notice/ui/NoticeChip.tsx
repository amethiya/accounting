import { NOTICE_SOON_DAYS } from '@books/shared';
import type { NoticeView } from '@books/shared';

import { useNoticesTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';

/** An open notice shows how long is left to reply; the others show where they stand. */
export function NoticeChip({ notice }: { notice: Pick<NoticeView, 'status' | 'daysLeft'> }) {
  const { t } = useNoticesTranslation();
  const days = notice.daysLeft;
  if (notice.status !== 'open' || days === null) return <StatusChip tone={notice.status === 'closed' ? 'success' : 'info'}>{t(`notices:status.${notice.status}`)}</StatusChip>;
  const text = days < 0 ? t('notices:left.late', { count: -days }) : days === 0 ? t('notices:left.today') : t('notices:left.left', { count: days });
  return <StatusChip tone={days < 0 ? 'danger' : days <= NOTICE_SOON_DAYS ? 'warning' : 'neutral'}>{text}</StatusChip>;
}
