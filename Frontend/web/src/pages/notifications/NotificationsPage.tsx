import { Bell, CheckCheck, Settings2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { NotificationRow, useNotifications, useReadAllNotifications, useUnreadNotificationCount } from '../../entities/notification/index.js';
import { NotificationPreferencesSheet } from '../../features/edit-notification-preferences/index.js';
import { useOpenNotification } from '../../features/open-notification/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { usePageCrumb } from '../../shared/lib/page-crumb.js';
import { Alert, Button, Card, EmptyState, PageContainer, PageHeader, SegmentedControl, Skeleton } from '../../shared/ui/index.js';

const PAGE_SIZE = 25;
/** `/notifications?open=<id>`: the link in an alert email. */
const OPEN_PARAM = 'open';

/** Every alert the user has, from all their companies (T-2601), and where they choose which ones they get. */
export function NotificationsPage() {
  const { t } = useAppTranslation('notifications');
  usePageCrumb(t('title'));
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [choosing, setChoosing] = useState(false);
  const { rows, isPending, isError, error, hasNextPage, isFetchingNextPage, fetchNextPage } = useNotifications({ unread: filter === 'unread', pageSize: PAGE_SIZE });
  const unread = useUnreadNotificationCount().data ?? 0;
  const readAll = useReadAllNotifications();
  const { open, opening } = useOpenNotification();

  // The id is taken out of the address first: Back then returns to this list instead of opening the alert again.
  const target = params.get(OPEN_PARAM);
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (handled.current === target) return;
    handled.current = target;
    if (!target) return;
    setParams({}, { replace: true });
    void open(target);
  }, [target, open, setParams]);

  return (
    <PageContainer width="narrow">
      <PageHeader
        title={t('title')}
        description={t('description')}
        secondaryActions={
          <>
            <Button type="button" variant="secondary" disabled={unread === 0} loading={readAll.isPending} onClick={() => readAll.mutate()}>
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              {t('markAllRead')}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setChoosing(true)}>
              <Settings2 className="h-4 w-4" aria-hidden="true" />
              {t('settings')}
            </Button>
          </>
        }
      />
      <SegmentedControl
        aria-label={t('filter.label')}
        className="self-start"
        value={filter}
        onValueChange={(value) => setFilter(value === 'unread' ? 'unread' : 'all')}
        options={[
          { value: 'all', label: t('filter.all') },
          { value: 'unread', label: t('filter.unread') },
        ]}
      />
      {isPending ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : isError ? (
        <Alert tone="danger" title={translateApiError(error)} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={t(filter === 'unread' ? 'emptyUnread.title' : 'empty.title')}
          description={t(filter === 'unread' ? 'emptyUnread.description' : 'empty.description')}
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <ul aria-label={t('title')} className="divide-y divide-border">
            {rows.map((alert) => (
              <li key={alert.id}>
                <NotificationRow alert={alert} disabled={opening} onOpen={(row) => void open(row.id)} />
              </li>
            ))}
          </ul>
        </Card>
      )}
      {hasNextPage ? (
        <Button type="button" variant="secondary" className="self-center" loading={isFetchingNextPage} onClick={() => void fetchNextPage()}>
          {t('loadMore')}
        </Button>
      ) : null}
      {choosing ? <NotificationPreferencesSheet open onOpenChange={setChoosing} /> : null}
    </PageContainer>
  );
}
