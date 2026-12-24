import type { NotificationView } from '@books/shared';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { openAlert } from '../features/alerts/openAlert';
import { alertSentence } from '../features/alerts/sentence';
import { listAlerts, readAlert, readAllAlerts } from '../shared/api/endpoints';
import { errorText, useT } from '../shared/i18n';
import { formatDateTime } from '../shared/lib/dates';
import { useAlertsKey } from '../shared/session/useAccess';
import { useBack } from '../shared/session/useBack';
import { Button, Chip, Empty, Failed, ListRow, Loading, Notice, Screen } from '../shared/ui';
import type { Tone } from '../shared/ui';

export default function Alerts() {
  const { t, language } = useT();
  const back = useBack();
  const key = useAlertsKey();
  const queryClient = useQueryClient();
  const [note, setNote] = useState<{ tone: Exclude<Tone, 'neutral'>; text: string } | null>(null);
  const list = useInfiniteQuery({
    queryKey: [...key, 'list'],
    queryFn: ({ pageParam, signal }) => listAlerts(pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  const failed = (error: unknown) => setNote({ tone: 'danger', text: errorText(error) });
  const open = useMutation({
    mutationFn: async (alert: NotificationView) => {
      if (!alert.readAt) await readAlert(alert.id);
      return openAlert(alert.link);
    },
    onMutate: () => setNote(null),
    onSuccess: (opened) => (opened ? undefined : setNote({ tone: 'info', text: t('alerts.onWebsite') })),
    onError: failed,
    onSettled: refresh,
  });
  const readAll = useMutation({ mutationFn: readAllAlerts, onMutate: () => setNote(null), onError: failed, onSettled: refresh });
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <Screen title={t('alerts.title')} onBack={back} onRefresh={() => void refresh()} refreshing={list.isRefetching && !list.isFetchingNextPage}>
      {note ? <Notice tone={note.tone}>{note.text}</Notice> : null}
      {rows.some((a) => !a.readAt) ? <Button kind="secondary" label={t('alerts.readAll')} busy={readAll.isPending} onPress={() => readAll.mutate()} /> : null}
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <Failed error={list.error} onRetry={() => void list.refetch()} />
      ) : rows.length === 0 ? (
        <Empty>{t('alerts.none')}</Empty>
      ) : (
        rows.map((a) => (
          <ListRow
            key={a.id}
            title={alertSentence(a, language)}
            caption={[a.company?.name, formatDateTime(a.createdAt)].filter(Boolean).join(' · ')}
            {...(a.readAt ? {} : { chips: <Chip tone="info" label={t('alerts.unread')} /> })}
            onPress={() => {
              if (!open.isPending) open.mutate(a);
            }}
          />
        ))
      )}
      {list.hasNextPage ? <Button kind="secondary" label={t('actions.loadMore')} busy={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} /> : null}
    </Screen>
  );
}
