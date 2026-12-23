import { TASK_STATUSES } from '@books/shared';
import type { TaskStatus, TaskView } from '@books/shared';

import { TaskDue, TaskPriorityChip, TaskProgress, taskPeriodLabel, useTasks } from '../../entities/firm-task/index.js';
import { TaskQuickActions } from '../../features/manage-firm-task/index.js';
import type { TaskListParams } from '../../shared/api/practice-tasks.js';
import { useTasksTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Badge, Button, Skeleton } from '../../shared/ui/index.js';

export type TaskFilters = Pick<TaskListParams, 'companyId' | 'assignee' | 'due' | 'priority' | 'search'>;

/** Three columns, one per status, each loading its own pages so a long "Done" never hides open work. */
export function TaskBoard({ filters, onOpen }: { filters: TaskFilters; onOpen: (id: string) => void }) {
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
      {TASK_STATUSES.map((status) => (
        <TaskColumn key={status} status={status} filters={filters} onOpen={onOpen} />
      ))}
    </div>
  );
}

function TaskColumn({ status, filters, onOpen }: { status: TaskStatus; filters: TaskFilters; onOpen: (id: string) => void }) {
  const { t } = useTasksTranslation();
  const list = useTasks({ ...filters, status, sort: status === 'done' ? 'completedAt:desc' : 'dueOn:asc' }, 25);

  return (
    <section aria-label={t(`tasks:status.${status}`)} className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface-muted p-3">
      <header className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text">{t(`tasks:status.${status}`)}</h2>
        {list.data ? <Badge className="tabular-nums">{list.total}</Badge> : null}
      </header>
      {list.isLoading ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : list.error ? (
        <ApiErrorState error={list.error} onRetry={() => void list.refetch()} what={t('tasks:what.tasks')} />
      ) : list.rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-text-muted">{t(`tasks:board.empty.${status}`)}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.rows.map((task) => (
            <li key={task.id}>
              <TaskCard task={task} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      )}
      {list.hasNextPage ? (
        <Button type="button" variant="outline" size="sm" loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
          {t('tasks:list.loadMore')}
        </Button>
      ) : null}
    </section>
  );
}

function TaskCard({ task, onOpen }: { task: TaskView; onOpen: (id: string) => void }) {
  const { t, i18n } = useTasksTranslation();
  return (
    <article className="flex flex-col gap-2 rounded-md border border-border bg-surface p-3 shadow-card">
      <button
        type="button"
        className="rounded-sm text-left text-sm font-medium text-text hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => onOpen(task.id)}
      >
        {task.title}
        {task.period ? <span className="font-normal text-text-muted"> · {taskPeriodLabel(task.period.frequency, task.period.start, i18n.language)}</span> : null}
      </button>
      <p className="truncate text-sm text-text-muted">{task.company?.name ?? t('tasks:ownWork')}</p>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <TaskDue dueOn={task.dueOn} overdue={task.overdue} dueSoon={task.dueSoon} />
        <TaskPriorityChip priority={task.priority} />
        <TaskProgress task={task} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={task.assignee ? 'truncate text-sm text-text' : 'text-sm text-text-subtle'}>{task.assignee?.name ?? t('tasks:unassigned')}</span>
        <TaskQuickActions task={task} />
      </div>
    </article>
  );
}
