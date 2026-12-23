import type { TaskView } from '@books/shared';

import { translateApiError, useTasksTranslation } from '../../../shared/i18n/index.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import { Button, toast } from '../../../shared/ui/index.js';
import { useTaskMutations } from '../model/useTaskMutations.js';
import type { TaskPatch } from '../model/useTaskMutations.js';

/** The one or two next steps for a task: take it, start it, finish it or reopen it. Nothing shows that the server would refuse. */
export function TaskQuickActions({ task }: { task: TaskView }) {
  const { t } = useTasksTranslation();
  const userId = useSessionStore((state) => state.user?.id ?? null);
  const { update } = useTaskMutations();

  async function run(patch: TaskPatch, done: string) {
    try {
      await update.mutateAsync({ task, patch });
      toast({ tone: 'success', title: done });
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    }
  }

  const canTake = userId !== null && task.assignee === null && task.can.claim && task.status !== 'done';
  const next = task.status === 'pending' ? 'in_progress' : task.status === 'in_progress' ? 'done' : 'pending';
  if (!canTake && !task.can.changeStatus) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {canTake ? (
        <Button type="button" size="sm" variant="outline" disabled={update.isPending} aria-label={t('tasks:action.takeNamed', { title: task.title })} onClick={() => void run({ assigneeId: userId }, t('tasks:toast.taken'))}>
          {t('tasks:action.take')}
        </Button>
      ) : null}
      {task.can.changeStatus ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={update.isPending}
          aria-label={t(`tasks:action.toNamed.${next}`, { title: task.title })}
          onClick={() => void run({ status: next }, t(`tasks:toast.status.${next}`))}
        >
          {t(`tasks:action.to.${next}`)}
        </Button>
      ) : null}
    </div>
  );
}
