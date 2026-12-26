import { NOTICE_SOON_DAYS } from '@books/shared';
import type { NoticeView } from '@books/shared';

import { noticeText } from '../../shared/i18n';
import { Chip } from '../../shared/ui';

function timeLeft(days: number): string {
  if (days < 0) return noticeText('left.late', { count: -days });
  return days === 0 ? noticeText('left.today') : noticeText('left.left', { count: days });
}

/** "3 days left" while it needs a reply, and how it stands afterwards. */
export function NoticeState({ notice: { status, daysLeft } }: { notice: Pick<NoticeView, 'status' | 'daysLeft'> }) {
  if (status !== 'open' || daysLeft === null) return <Chip tone={status === 'open' ? 'info' : 'success'} label={noticeText(`status.${status}`)} />;
  return <Chip tone={daysLeft < 0 ? 'danger' : daysLeft <= NOTICE_SOON_DAYS ? 'warning' : 'info'} label={timeLeft(daysLeft)} />;
}
