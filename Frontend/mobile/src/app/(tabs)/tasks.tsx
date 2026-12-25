import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { AddTask } from '../../features/tasks/AddTask';
import { TaskRow } from '../../features/tasks/TaskRow';
import { listTasks, taskSummary } from '../../shared/api/endpoints';
import { useT } from '../../shared/i18n';
import { useWorkspaceKey } from '../../shared/session/useAccess';
import { Button, Empty, Failed, Loading, Notice, Screen, Segments } from '../../shared/ui';

const VIEWS = {
  mine: { assignee: 'me' },
  everyone: {},
  finished: { status: 'done', sort: 'completedAt:desc' },
} as const;
type View = keyof typeof VIEWS;
const NOTHING = { mine: 'tasks.noneMine', everyone: 'tasks.none', finished: 'tasks.noneDone' } as const;

export default function Tasks() {
  const { t } = useT();
  const key = useWorkspaceKey();
  const [view, setView] = useState<View>('mine');
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const summary = useQuery({ queryKey: [...key, 'tasks', 'summary'], queryFn: ({ signal }) => taskSummary(signal) });
  const list = useInfiniteQuery({
    queryKey: [...key, 'tasks', 'list', view],
    queryFn: ({ pageParam, signal }) => listTasks({ ...VIEWS[view], page: pageParam }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
  });
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <Screen inTabs title={t('tasks.title')} onRefresh={() => void list.refetch()} refreshing={list.isRefetching && !list.isFetchingNextPage}>
      <Segments value={view} onChange={(v) => {
          setView(v);
          setAdded(false);
        }} options={(Object.keys(VIEWS) as View[]).map((v) => ({ key: v, label: t(`tasks.${v}`) }))} />
      {added ? <Notice tone="success">{t('tasks.added')}</Notice> : null}
      {summary.data?.can.create ? <Button kind="secondary" label={t('tasks.add')} onPress={() => {
            setAdded(false);
            setAdding(true);
          }} /> : null}
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <Failed error={list.error} onRetry={() => void list.refetch()} />
      ) : rows.length === 0 ? (
        <Empty>{t(NOTHING[view])}</Empty>
      ) : (
        rows.map((task) => <TaskRow key={task.id} task={task} showPerson={view !== 'mine'} />)
      )}
      {list.hasNextPage ? <Button kind="secondary" label={t('actions.loadMore')} busy={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} /> : null}
      <AddTask
        open={adding}
        onClose={() => setAdding(false)}
        onAdded={() => {
          setAdding(false);
          setAdded(true);
        }}
      />
    </Screen>
  );
}
