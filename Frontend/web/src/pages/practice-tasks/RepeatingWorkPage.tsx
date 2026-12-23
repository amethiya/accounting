import type { TaskRuleSuggestion, TaskRuleView } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { CalendarSync, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';

import { taskPeriodLabel, useTaskRules, useTaskSummary } from '../../entities/firm-task/index.js';
import { TaskRuleDialog, useTaskRuleMutations } from '../../features/manage-task-rule/index.js';
import { translateApiError, useTasksTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { ApiErrorState, Button, ConfirmDialog, DataTable, DropdownMenuItem, EmptyState, RowActionsMenu, SectionCard, StatusChip, toast } from '../../shared/ui/index.js';

type Editing = { rule: TaskRuleView | null; suggestion: TaskRuleSuggestion | null };

/** `/practice/tasks/repeating` (T-2613): work that comes back every month, quarter or year, and the tasks it creates on its own. */
export function RepeatingWorkPage() {
  const { t, i18n } = useTasksTranslation();
  const summary = useTaskSummary();
  const allowed = summary.data?.can.manageRepeating === true;
  const query = useTaskRules(allowed);
  const { update, remove } = useTaskRuleMutations();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<TaskRuleView | null>(null);

  const rules = query.data?.rules ?? [];
  // A suggestion disappears once the firm has repeating work with that name and rhythm.
  const suggestions = (query.data?.suggestions ?? []).filter((s) => !rules.some((r) => r.title.trim().toLowerCase() === s.title.toLowerCase() && r.frequency === s.frequency));

  async function setActive(rule: TaskRuleView, active: boolean) {
    try {
      const saved = await update.mutateAsync({
        id: rule.id,
        body: {
          title: rule.title,
          notes: rule.notes,
          priority: rule.priority,
          frequency: rule.frequency,
          dueDay: rule.dueDay,
          dueMonthOffset: rule.dueMonthOffset,
          leadDays: rule.leadDays,
          appliesTo: rule.appliesTo,
          companyIds: rule.companies.map((c) => c.id),
          assignTo: rule.assignTo,
          ...(rule.assignTo === 'person' ? { assigneeId: rule.assignee?.id ?? null } : {}),
          active,
          expectedVersion: rule.version,
        },
      });
      toast({ tone: 'success', title: !active ? t('tasks:rule.paused') : saved.created > 0 ? t('tasks:rule.savedWithTasks', { count: saved.created }) : t('tasks:rule.resumed') });
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await remove.mutateAsync(deleting.id);
      toast({ tone: 'success', title: t('tasks:rule.deleted') });
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    } finally {
      setDeleting(null);
    }
  }

  const columns = useMemo<ColumnDef<TaskRuleView, unknown>[]>(
    () => [
      { id: 'title', header: t('tasks:rule.col.work'), meta: { mobile: 'title' }, cell: ({ row }) => <span className="font-medium text-text">{row.original.title}</span> },
      { id: 'frequency', header: t('tasks:rule.col.frequency'), meta: { mobile: 'detail' }, cell: ({ row }) => t(`tasks:frequency.${row.original.frequency}`) },
      {
        id: 'clients',
        header: t('tasks:rule.col.clients'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => (
          <div className="flex flex-col">
            <span>{t(`tasks:rule.applies.${row.original.appliesTo}.label`)}</span>
            <span className="text-xs text-text-muted">{t('tasks:clients.count', { count: row.original.clientCount })}</span>
          </div>
        ),
      },
      {
        id: 'assign',
        header: t('tasks:rule.col.assign'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => (row.original.assignTo === 'person' ? (row.original.assignee?.name ?? t('tasks:unassigned')) : t(`tasks:rule.assign.${row.original.assignTo}`)),
      },
      {
        id: 'next',
        header: t('tasks:rule.col.next'),
        meta: { kind: 'date', mobile: 'detail' },
        cell: ({ row }) =>
          row.original.active ? (
            <div className="flex flex-col">
              <span className="tabular-nums">{formatDate(row.original.next.dueOn)}</span>
              <span className="text-xs text-text-muted">{taskPeriodLabel(row.original.frequency, row.original.next.periodStart, i18n.language)}</span>
            </div>
          ) : (
            <span className="text-text-subtle">—</span>
          ),
      },
      {
        id: 'state',
        header: t('tasks:col.status'),
        meta: { kind: 'status', mobile: 'detail' },
        cell: ({ row }) => <StatusChip tone={row.original.active ? 'success' : 'neutral'}>{t(row.original.active ? 'tasks:rule.on' : 'tasks:rule.off')}</StatusChip>,
      },
    ],
    [t, i18n.language],
  );

  if (query.isError && !query.data) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('tasks:what.rules')} />;
  if (summary.isError && !summary.data) return <ApiErrorState error={summary.error} onRetry={() => void summary.refetch()} what={t('tasks:what.rules')} />;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-sm text-text-muted">{t('tasks:rule.intro')}</p>
        <Button type="button" disabled={!allowed} onClick={() => setEditing({ rule: null, suggestion: null })}>
          <Plus aria-hidden="true" className="h-4 w-4" />
          {t('tasks:rule.new')}
        </Button>
      </div>

      {suggestions.length > 0 ? (
        <SectionCard title={t('tasks:rule.suggestions')} description={t('tasks:rule.suggestionsHint')}>
          <ul className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <li key={s.key}>
                <Button type="button" variant="outline" size="sm" onClick={() => setEditing({ rule: null, suggestion: s })}>
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  {t('tasks:rule.suggestion', { title: s.title, frequency: t(`tasks:frequency.${s.frequency}`), day: s.dueDay })}
                </Button>
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}

      <div className="rounded-lg border border-border bg-surface shadow-card">
        <DataTable
          tableId="practice.tasks.rules"
          density="compact"
          columns={columns}
          data={rules}
          loading={query.isPending}
          sort={null}
          onSortChange={() => undefined}
          getRowId={(row) => row.id}
          onRowClick={(row) => setEditing({ rule: row, suggestion: null })}
          rowActions={(row) => (
            <RowActionsMenu label={t('tasks:action.menu', { name: row.title })}>
              <DropdownMenuItem onSelect={() => setEditing({ rule: row, suggestion: null })}>{t('common:actions.edit')}</DropdownMenuItem>
              <DropdownMenuItem disabled={update.isPending} onSelect={() => void setActive(row, !row.active)}>
                {t(row.active ? 'tasks:rule.pause' : 'tasks:rule.resume')}
              </DropdownMenuItem>
              <DropdownMenuItem destructive onSelect={() => setDeleting(row)}>
                {t('tasks:action.delete')}
              </DropdownMenuItem>
            </RowActionsMenu>
          )}
          emptyState={<EmptyState icon={CalendarSync} title={t('tasks:rule.empty')} description={t('tasks:rule.emptyHint')} />}
        />
      </div>

      {editing ? <TaskRuleDialog rule={editing.rule} suggestion={editing.suggestion} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        tone="danger"
        title={t('tasks:rule.deleteTitle', { title: deleting?.title ?? '' })}
        description={t('tasks:rule.deleteBody')}
        confirmLabel={t('tasks:action.delete')}
        pending={remove.isPending}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
