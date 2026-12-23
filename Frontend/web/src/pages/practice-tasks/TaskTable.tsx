import type { TaskView } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';
import type { ReactNode } from 'react';

import type { TaskFilters } from './TaskBoard.js';
import { TaskDue, TaskPriorityChip, TaskStatusChip, taskPeriodLabel, useTasks } from '../../entities/firm-task/index.js';
import { useTasksTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, DataTable } from '../../shared/ui/index.js';

export interface TaskTableProps {
  filters: TaskFilters;
  /** Finished tasks instead of open ones. */
  done: boolean;
  onOpen: (id: string) => void;
  emptyState: ReactNode;
}

/** The same tasks as rows: everything not done, earliest due date first, or the finished ones, newest first. */
export function TaskTable({ filters, done, onOpen, emptyState }: TaskTableProps) {
  const { t, i18n } = useTasksTranslation();
  const list = useTasks({ ...filters, ...(done ? { status: 'done' as const, sort: 'completedAt:desc' as const } : { sort: 'dueOn:asc' as const }) });

  const columns = useMemo<ColumnDef<TaskView, unknown>[]>(
    () => [
      {
        id: 'task',
        header: t('tasks:col.task'),
        meta: { mobile: 'title' },
        cell: ({ row }) => (
          <div className="min-w-0 max-w-[26rem]">
            <div className="truncate font-medium text-text" title={row.original.title}>
              {row.original.title}
            </div>
            {row.original.period ? <div className="truncate text-xs text-text-muted">{taskPeriodLabel(row.original.period.frequency, row.original.period.start, i18n.language)}</div> : null}
          </div>
        ),
      },
      {
        id: 'client',
        header: t('tasks:col.client'),
        meta: { mobile: 'subtitle' },
        cell: ({ row }) => (
          <span className="block max-w-[16rem] truncate" title={row.original.company?.name}>
            {row.original.company?.name ?? t('tasks:ownWork')}
          </span>
        ),
      },
      {
        id: 'due',
        header: t('tasks:col.due'),
        meta: { kind: 'date', mobile: 'detail' },
        cell: ({ row }) => <TaskDue dueOn={row.original.dueOn} overdue={row.original.overdue} dueSoon={row.original.dueSoon} />,
      },
      {
        id: 'assignee',
        header: t('tasks:col.assignee'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => row.original.assignee?.name ?? <span className="text-text-subtle">{t('tasks:unassigned')}</span>,
      },
      { id: 'status', header: t('tasks:col.status'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => <TaskStatusChip status={row.original.status} /> },
      { id: 'priority', header: t('tasks:col.priority'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => <TaskPriorityChip priority={row.original.priority} /> },
    ],
    [t, i18n.language],
  );

  if (list.error) return <ApiErrorState error={list.error} onRetry={() => void list.refetch()} what={t('tasks:what.tasks')} />;
  return (
    <div className="flex flex-col gap-2">
      <div className="rounded-lg border border-border bg-surface shadow-card">
        <DataTable
          tableId="practice.tasks.list"
          density="compact"
          columns={columns}
          data={list.rows}
          loading={list.isLoading}
          sort={null}
          onSortChange={() => undefined}
          getRowId={(row) => row.id}
          onRowClick={(row) => onOpen(row.id)}
          emptyState={emptyState}
        />
      </div>
      {list.rows.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-text-muted">
          <span aria-live="polite">{t('tasks:list.shown', { shown: list.rows.length, total: list.total })}</span>
          {list.hasNextPage ? (
            <Button type="button" variant="outline" size="sm" loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
              {t('tasks:list.loadMore')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
