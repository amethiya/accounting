import { NOTIFICATION_KIND_TOPIC } from '@books/shared';
import type { NotificationTopic, NotificationView } from '@books/shared';
import { CalendarClock, CheckCircle2, ClipboardCheck, Files, Inbox, MessageSquare, Reply, RotateCcw, Signature, Undo2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDateTime } from '../../../shared/lib/dates.js';
import { formatRelative } from '../../../shared/lib/relativeTime.js';
import { cn } from '../../../shared/ui/index.js';
import { notificationSentence } from '../model/sentence.js';

const LOOK: Record<NotificationTopic, { icon: LucideIcon; tone: string }> = {
  review_waiting: { icon: ClipboardCheck, tone: 'bg-primary-subtle text-primary' },
  review_returned: { icon: Undo2, tone: 'bg-warning-subtle text-warning' },
  review_approved: { icon: CheckCircle2, tone: 'bg-success-subtle text-success' },
  review_comment: { icon: MessageSquare, tone: 'bg-info-subtle text-info' },
  request_new: { icon: Inbox, tone: 'bg-primary-subtle text-primary' },
  request_reply: { icon: Reply, tone: 'bg-info-subtle text-info' },
  papers_new: { icon: Files, tone: 'bg-info-subtle text-info' },
  papers_resend: { icon: RotateCcw, tone: 'bg-warning-subtle text-warning' },
  sign_off: { icon: Signature, tone: 'bg-primary-subtle text-primary' },
  due: { icon: CalendarClock, tone: 'bg-warning-subtle text-warning' },
};

export interface NotificationRowProps {
  alert: NotificationView;
  onOpen: (alert: NotificationView) => void;
  disabled?: boolean;
}

/** One alert: what happened, in which company and when. The whole row is one button; an unread one has a dot and bolder text. */
export function NotificationRow({ alert, onOpen, disabled = false }: NotificationRowProps) {
  const { t, i18n } = useAppTranslation('notifications');
  const { icon: Icon, tone } = LOOK[NOTIFICATION_KIND_TOPIC[alert.kind]];
  const unread = alert.readAt === null;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onOpen(alert)}
      className="flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-progress"
    >
      <span aria-hidden="true" className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', tone)}>
        <Icon className="h-4 w-4" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn('break-words text-sm text-text', unread && 'font-medium')}>
          {unread ? <span className="sr-only">{t('unreadMark')}: </span> : null}
          {notificationSentence(t, alert)}
        </span>
        <span className="flex min-w-0 gap-1.5 text-xs text-text-muted">
          {alert.company ? (
            <>
              <span className="truncate">{alert.company.name}</span>
              <span aria-hidden="true">·</span>
            </>
          ) : null}
          <span className="shrink-0 tabular-nums" title={formatDateTime(alert.createdAt)}>
            {formatRelative(alert.createdAt, i18n.language)}
          </span>
        </span>
      </span>
      {unread ? <span aria-hidden="true" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" /> : null}
    </button>
  );
}
