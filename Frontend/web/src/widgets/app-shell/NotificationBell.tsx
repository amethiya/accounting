import { Bell } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { NotificationRow, useNotifications, useReadAllNotifications, useUnreadNotificationCount } from '../../entities/notification/index.js';
import { useOpenNotification } from '../../features/open-notification/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, EmptyState, Popover, PopoverContent, PopoverTrigger, Skeleton } from '../../shared/ui/index.js';

export const NOTIFICATIONS_ROUTE = '/notifications';
const PREVIEW_SIZE = 8;

/** The bell in the topbar (T-2601): an unread badge and the latest alerts, from every company the user works in. */
export function NotificationBell() {
  const { t } = useAppTranslation('notifications');
  const [open, setOpen] = useState(false);
  const unread = useUnreadNotificationCount().data ?? 0;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="relative h-9 w-9 shrink-0"
          aria-label={unread > 0 ? t('bell.unread', { count: unread }) : t('bell.open')}
        >
          <Bell className="h-5 w-5" aria-hidden="true" />
          {unread > 0 ? (
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[0.625rem] font-semibold tabular-nums leading-none text-danger-foreground"
            >
              {unread > 99 ? '99+' : unread}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex max-h-[min(32rem,80vh)] flex-col">
        {/* Mounted only while open, so the list is always fresh and costs nothing when closed. */}
        <LatestAlerts unread={unread} onDone={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

function LatestAlerts({ unread, onDone }: { unread: number; onDone: () => void }) {
  const { t } = useAppTranslation('notifications');
  const { rows, isPending, isError, error } = useNotifications({ unread: false, pageSize: PREVIEW_SIZE });
  const readAll = useReadAllNotifications();
  const { open, opening } = useOpenNotification();
  return (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2">
        <h2 className="text-sm font-semibold text-text">{t('title')}</h2>
        <Button type="button" variant="ghost" size="sm" disabled={unread === 0} loading={readAll.isPending} onClick={() => readAll.mutate()}>
          {t('markAllRead')}
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {isPending ? (
          <div className="flex flex-col gap-3 p-4" aria-busy="true">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : isError ? (
          <Alert tone="danger" className="m-4" title={translateApiError(error)} />
        ) : rows.length === 0 ? (
          <EmptyState variant="inline" icon={Bell} title={t('empty.title')} description={t('empty.description')} />
        ) : (
          <ul aria-label={t('title')} className="divide-y divide-border">
            {rows.map((alert) => (
              <li key={alert.id}>
                <NotificationRow alert={alert} disabled={opening} onOpen={(row) => void open(row.id).then(onDone)} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="border-t border-border p-1">
        <Button asChild variant="ghost" size="sm" className="w-full">
          <Link to={NOTIFICATIONS_ROUTE} onClick={onDone}>
            {t('bell.seeAll')}
          </Link>
        </Button>
      </div>
    </>
  );
}
