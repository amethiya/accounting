import type { TaskStatus, TaskView } from '@books/shared';
import { useRouter } from 'expo-router';

import { useT } from '../../shared/i18n';
import { formatDate } from '../../shared/lib/dates';
import { Chip, ListRow } from '../../shared/ui';
import type { Tone } from '../../shared/ui';

const TONES: Record<TaskStatus, Tone> = { pending: 'neutral', in_progress: 'info', done: 'success' };

/** Where a task stands, and what makes it urgent. */
export function TaskChips({ task }: { task: TaskView }) {
  const { t } = useT();
  return (
    <>
      <Chip tone={TONES[task.status]} label={t(`tasks.status.${task.status}`)} />
      {task.overdue ? <Chip tone="danger" label={t('tasks.overdue')} /> : task.dueSoon ? <Chip tone="warning" label={t('tasks.soon')} /> : null}
      {task.priority === 'high' && task.status !== 'done' ? <Chip tone="warning" label={t('tasks.high')} /> : null}
    </>
  );
}

export function TaskRow({ task, showPerson }: { task: TaskView; showPerson: boolean }) {
  const { t } = useT();
  const router = useRouter();
  const facts = [task.company?.name ?? t('tasks.ownWork'), task.dueOn ? formatDate(task.dueOn) : null, showPerson ? (task.assignee?.name ?? t('tasks.unassigned')) : null];
  return <ListRow title={task.title} caption={facts.filter(Boolean).join(' · ')} chips={<TaskChips task={task} />} onPress={() => router.push({ pathname: '/task/[id]', params: { id: task.id } })} />;
}
