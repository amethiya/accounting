import type { PortalUploadStatus } from '@books/shared';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { WaitingToSend } from '../../features/outbox/WaitingToSend';
import { MissingPapers } from '../../features/papers/Months';
import { PaperRow } from '../../features/papers/PaperRow';
import { listCustomerPapers, listPapers, paperMonths } from '../../shared/api/endpoints';
import { useT } from '../../shared/i18n';
import { useDebounced } from '../../shared/lib/useDebounced';
import { useSession } from '../../shared/session/store';
import { useAccess, useWorkspaceKey } from '../../shared/session/useAccess';
import { Button, Empty, Failed, Field, Loading, Screen, Segments, Txt } from '../../shared/ui';

const STATUSES: readonly PortalUploadStatus[] = ['new', 'done', 'resend'];

/** For the accounting firm: what all its customers sent. */
function Inbox() {
  const { t } = useT();
  const router = useRouter();
  const key = useWorkspaceKey();
  const { can } = useAccess();
  const mayRemind = can('portal.approve');
  const [status, setStatus] = useState<PortalUploadStatus>('new');
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim());
  const list = useInfiniteQuery({
    queryKey: [...key, 'papers', 'paperList', status, term],
    queryFn: ({ pageParam, signal }) => listCustomerPapers({ status, search: term, page: pageParam }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
  const counts = list.data?.pages[0]?.counts;
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <Screen inTabs title={t('papers.inbox')} onRefresh={() => void list.refetch()} refreshing={list.isRefetching && !list.isFetchingNextPage}>
      {mayRemind ? <Button kind="secondary" label={t('nudge.title')} onPress={() => router.push('/nudge')} /> : null}
      <Segments value={status} onChange={setStatus} options={STATUSES.map((s) => ({ key: s, label: `${t(`papers.status.accountant.${s}`)}${counts ? ` (${counts[s]})` : ''}` }))} />
      <Field label={t('papers.search')} value={search} onChangeText={setSearch} autoCorrect={false} />
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <Failed error={list.error} onRetry={() => void list.refetch()} />
      ) : rows.length === 0 ? (
        <Empty>{t(status === 'new' && !term ? 'papers.noneNew' : 'papers.noneHere')}</Empty>
      ) : (
        rows.map((p) => <PaperRow key={p.id} paper={p} />)
      )}
      {list.hasNextPage ? <Button kind="secondary" label={t('actions.loadMore')} busy={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} /> : null}
    </Screen>
  );
}

/** For one business: what is still needed, what must be sent again, and everything it sent. */
function MyPapers() {
  const { t } = useT();
  const router = useRouter();
  const key = useWorkspaceKey();
  const { can } = useAccess();
  const maySend = can('portal.create');
  const months = useQuery({ queryKey: [...key, 'paperMonths'], queryFn: ({ signal }) => paperMonths(signal) });
  const again = useInfiniteQuery({
    queryKey: [...key, 'papers', 'paperList', 'resend'],
    queryFn: ({ signal }) => listPapers({ status: 'resend', page: 1 }, signal),
    initialPageParam: 1,
    getNextPageParam: () => undefined,
  });
  const list = useInfiniteQuery({
    queryKey: [...key, 'papers', 'paperList', 'all'],
    queryFn: ({ pageParam, signal }) => listPapers({ page: pageParam }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
  });
  const toSendAgain = again.data?.pages.flatMap((p) => p.data) ?? [];
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];
  const refresh = () => void Promise.all([months.refetch(), again.refetch(), list.refetch()]);
  return (
    <Screen inTabs title={t('papers.title')} onRefresh={refresh} refreshing={list.isRefetching && !list.isFetchingNextPage}>
      {maySend ? <Button label={t('papers.send')} onPress={() => router.push('/send')} /> : null}
      <WaitingToSend kind="papers" />
      {toSendAgain.length > 0 ? <Txt as="heading">{t('papers.again')}</Txt> : null}
      {toSendAgain.map((p) => (
        <PaperRow key={p.id} paper={p} />
      ))}
      {months.data?.on ? <MissingPapers view={months.data} /> : null}
      <Txt as="heading">{t('papers.sent')}</Txt>
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <Failed error={list.error} onRetry={refresh} />
      ) : rows.length === 0 ? (
        <Empty>{t('papers.none')}</Empty>
      ) : (
        rows.map((p) => <PaperRow key={p.id} paper={p} />)
      )}
      {list.hasNextPage ? <Button kind="secondary" label={t('actions.loadMore')} busy={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} /> : null}
    </Screen>
  );
}

export default function Papers() {
  const firm = useSession((s) => s.workspace?.kind === 'firm');
  return firm ? <Inbox /> : <MyPapers />;
}
