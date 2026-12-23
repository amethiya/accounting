import type { TaskView } from '@books/shared';
import { ListChecks, MessageSquare } from 'lucide-react';

import { useTasksTranslation } from '../../../shared/i18n/index.js';

/** Steps done and the number of comments. Nothing at all when the task has neither. */
export function TaskProgress({ task }: { task: Pick<TaskView, 'steps' | 'comments'> }) {
  const { t } = useTasksTranslation();
  if (task.steps.total === 0 && task.comments === 0) return null;
  return (
    <span className="inline-flex items-center gap-3 text-xs tabular-nums text-text-muted">
      {task.steps.total > 0 ? (
        <span className="inline-flex items-center gap-1" title={t('tasks:steps.progress', { done: task.steps.done, total: task.steps.total })}>
          <ListChecks aria-hidden="true" className="h-3.5 w-3.5" />
          <span className="sr-only">{t('tasks:steps.title')}</span>
          {task.steps.done}/{task.steps.total}
        </span>
      ) : null}
      {task.comments > 0 ? (
        <span className="inline-flex items-center gap-1" title={t('tasks:comments.title')}>
          <MessageSquare aria-hidden="true" className="h-3.5 w-3.5" />
          <span className="sr-only">{t('tasks:comments.title')}</span>
          {task.comments}
        </span>
      ) : null}
    </span>
  );
}
