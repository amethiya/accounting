import type { ReviewActor } from '@books/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { ApprovalRow } from '../../features/approvals/ApprovalRow';
import { listFirmQueue, listSentByMe, listWaitingForMe } from '../../shared/api/endpoints';
import { useT } from '../../shared/i18n';
import { useSession } from '../../shared/session/store';
import { useAccess, useWorkspaceKey } from '../../shared/session/useAccess';
import { useReload } from '../../shared/session/useReload';
import { Button, Empty, Failed, Loading, Screen, Segments } from '../../shared/ui';

const nameOf = (actor: ReviewActor) => actor.name;

function CompanyList({ tab }: { tab: 'waiting' | 'sent' }) {
  const { t } = useT();
  const key = useWorkspaceKey();
  const list = useInfiniteQuery({
    queryKey: [...key, 'review', tab],
    queryFn: ({ pageParam, signal }) => (tab === 'waiting' ? listWaitingForMe(pageParam, signal) : listSentByMe(pageParam, signal)),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
  });
  if (list.isPending) return <Loading />;
  if (list.isError) return <Failed error={list.error} onRetry={() => void list.refetch()} />;
  const items = list.data.pages.flatMap((p) => p.data);
  if (items.length === 0) return <Empty>{t(tab === 'waiting' ? 'approvals.emptyWaiting' : 'approvals.emptySent')}</Empty>;
  return (
    <>
      {items.map((item) => (
        <ApprovalRow key={item.id} item={item} showState={tab === 'sent'} {...(tab === 'waiting' ? { from: nameOf(item.submittedBy) } : {})} />
      ))}
      {list.hasNextPage ? <Button kind="secondary" label={t('actions.loadMore')} busy={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} /> : null}
    </>
  );
}

function FirmList() {
  const { t } = useT();
  const key = useWorkspaceKey();
  const list = useInfiniteQuery({
    queryKey: [...key, 'review', 'queue'],
    queryFn: ({ pageParam, signal }) => listFirmQueue(pageParam, signal),
    initialPageParam: '',
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  if (list.isPending) return <Loading />;
  if (list.isError) return <Failed error={list.error} onRetry={() => void list.refetch()} />;
  const items = list.data.pages.flatMap((p) => p.data);
  if (items.length === 0) return <Empty>{t('approvals.emptyWaiting')}</Empty>;
  return (
    <>
      {items.map((item) => (
        <ApprovalRow key={item.id} item={item} company={item.company} late={item.overSla} />
      ))}
      {list.hasNextPage ? <Button kind="secondary" label={t('actions.loadMore')} busy={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} /> : null}
    </>
  );
}

export default function Approvals() {
  const { t } = useT();
  const reload = useReload('review');
  const firm = useSession((s) => s.workspace?.kind === 'firm');
  const { canApprove, isPending } = useAccess();
  const [picked, setPicked] = useState<'waiting' | 'sent'>('waiting');
  const tab = canApprove ? picked : 'sent';
  return (
    <Screen inTabs title={t('tabs.approvals')} {...reload}>
      {!firm && canApprove ? (
        <Segments value={tab} onChange={setPicked} options={[{ key: 'waiting', label: t('approvals.waiting') }, { key: 'sent', label: t('approvals.sent') }]} />
      ) : null}
      {firm ? <FirmList /> : isPending ? <Loading /> : <CompanyList key={tab} tab={tab} />}
    </Screen>
  );
}
