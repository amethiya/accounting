import { TASK_COMMENT_MAX } from '@books/shared';
import type { TaskStatus } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { TaskChips } from '../../features/tasks/TaskRow';
import { ApiError } from '../../shared/api/client';
import { addTaskComment, getTask, taskDiscussion, tickStep, updateTask } from '../../shared/api/endpoints';
import { errorText, useT } from '../../shared/i18n';
import { formatDate, formatDateTime } from '../../shared/lib/dates';
import { useSession } from '../../shared/session/store';
import { useWorkspaceKey } from '../../shared/session/useAccess';
import { useBack } from '../../shared/session/useBack';
import { Button, Card, Failed, Field, Loading, Notice, Row, Screen, Tick, Txt } from '../../shared/ui';

const NEXT: Record<TaskStatus, readonly TaskStatus[]> = { pending: ['in_progress', 'done'], in_progress: ['done'], done: ['pending'] };

export default function TaskScreen() {
  const { t } = useT();
  const back = useBack('/(tabs)/tasks');
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const userId = useSession((s) => s.user?.id ?? '');
  const { id } = useLocalSearchParams<{ id: string }>();
  const [comment, setComment] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const taskKey = [...key, 'tasks', 'one', id];
  const task = useQuery({ queryKey: taskKey, queryFn: ({ signal }) => getTask(id, signal) });
  const talk = useQuery({ queryKey: [...taskKey, 'discussion'], queryFn: ({ signal }) => taskDiscussion(id, signal) });

  const common = {
    onMutate: () => setFailure(null),
    onError: (error: unknown) => setFailure(error instanceof ApiError && error.status === 409 ? t('tasks.conflict') : errorText(error)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [...key, 'tasks'] }),
  };
  const change = useMutation({ mutationFn: (next: { status?: TaskStatus; assigneeId?: string }) => updateTask(id, { ...next, expectedVersion: task.data?.version ?? 1 }), ...common });
  const tick = useMutation({ mutationFn: (step: { id: string; done: boolean }) => tickStep(id, step.id, step.done), ...common });
  const say = useMutation({ mutationFn: () => addTaskComment(id, comment.trim()), ...common, onSuccess: () => setComment('') });
  const d = task.data;
  const busy = change.isPending;
  return (
    <Screen
      title={d?.title ?? ''}
      {...(d ? { subtitle: d.company?.name ?? t('tasks.ownWork') } : {})}
      onBack={back}
      onRefresh={() => void Promise.all([task.refetch(), talk.refetch()])}
      refreshing={task.isRefetching}
      footer={
        d && (d.can.changeStatus || (!d.assignee && d.can.claim)) ? (
          d.can.changeStatus ? (
            NEXT[d.status].map((status, i, all) => (
              <Button key={status} style={{ flex: 1 }} kind={i === all.length - 1 && status === 'done' ? 'primary' : 'secondary'} label={t(`tasks.to.${status}`)} disabled={busy} onPress={() => change.mutate({ status })} />
            ))
          ) : (
            <Button style={{ flex: 1 }} label={t('tasks.take')} busy={busy} onPress={() => change.mutate({ assigneeId: userId })} />
          )
        ) : null
      }
    >
      {failure ? <Notice tone="danger">{failure}</Notice> : null}
      {task.isPending ? (
        <Loading />
      ) : task.isError ? (
        <Failed error={task.error} onRetry={() => void task.refetch()} />
      ) : d ? (
        <Card>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <TaskChips task={d} />
          </View>
          <Row label={t('tasks.dueLabel')} value={d.dueOn ? formatDate(d.dueOn) : t('tasks.due.none')} />
          <Row label={t('tasks.with')} value={d.assignee?.name ?? t('tasks.unassigned')} />
          {d.notes ? <Txt>{d.notes}</Txt> : null}
          {d.can.changeStatus && !d.assignee && d.can.claim ? <Button kind="secondary" label={t('tasks.take')} busy={busy} onPress={() => change.mutate({ assigneeId: userId })} /> : null}
        </Card>
      ) : null}
      {talk.data && talk.data.steps.length > 0 ? (
        <Card>
          <Txt as="heading">{t('tasks.steps')}</Txt>
          {talk.data.steps.map((s) => (
            <Tick key={s.id} label={s.title} checked={s.done} disabled={!talk.data.can.steps || tick.isPending} onChange={(done) => tick.mutate({ id: s.id, done })} />
          ))}
        </Card>
      ) : null}
      {talk.data && (talk.data.comments.length > 0 || talk.data.can.comment) ? (
        <Card style={{ gap: 12 }}>
          <Txt as="heading">{t('tasks.comments')}</Txt>
          {talk.data.comments.map((c) => (
            <View key={c.id}>
              <Txt as="small" color="textMuted">{t('tasks.by', { name: c.author.name, when: formatDateTime(c.createdAt) })}</Txt>
              <Txt>{c.body}</Txt>
            </View>
          ))}
          {talk.data.can.comment ? (
            <>
              <Field label={t('tasks.comment')} value={comment} onChangeText={setComment} maxLength={TASK_COMMENT_MAX} multiline />
              <Button kind="secondary" label={t('tasks.addComment')} disabled={!comment.trim()} busy={say.isPending} onPress={() => say.mutate()} />
            </>
          ) : null}
        </Card>
      ) : null}
    </Screen>
  );
}
