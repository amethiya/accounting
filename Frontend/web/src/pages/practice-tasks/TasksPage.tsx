import { TASK_DUE_SOON_DAYS, TASK_PRIORITIES } from '@books/shared';
import type { TaskPriority } from '@books/shared';
import { AlarmClock, CalendarClock, ListTodo, Plus, UserRound, UserRoundX } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';

import { TaskBoard } from './TaskBoard.js';
import type { TaskFilters } from './TaskBoard.js';
import { TaskTable } from './TaskTable.js';
import { ClientPicker, useEngagements } from '../../entities/engagement/index.js';
import type { PickedClient } from '../../entities/engagement/index.js';
import { useTaskFirmId, useTaskPeople, useTaskSummary } from '../../entities/firm-task/index.js';
import { TaskDrawer } from '../../features/manage-firm-task/index.js';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue.js';
import { useTasksTranslation } from '../../shared/i18n/index.js';
import { Button, EmptyState, FilterBar, SegmentedControl, Select, StatCard } from '../../shared/ui/index.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SEARCH_MIN = 2;
const ANY = 'any';
const ACTIVE_CARD = 'ring-2 ring-primary';
const FILTER_KEYS = ['client', 'assignee', 'due', 'priority', 'q'] as const;

/** What a link from "Every client" carries, so the filter can show the client's name at once. */
export interface TasksNavState {
  client?: PickedClient;
}

/**
 * `/practice/tasks` (T-2611): the firm's work as a board or a list. Filters, the view, the open task (`?task=<id>`) and the
 * new-task form (`?new=1`) live in the URL, so every one of them can be linked to.
 */
export function TasksPage() {
  const { t } = useTasksTranslation();
  const location = useLocation();
  const firmId = useTaskFirmId();
  const [params, setParams] = useSearchParams();
  const summary = useTaskSummary();
  const people = useTaskPeople();
  const counts = summary.data;
  const can = summary.data?.can;

  function patch(change: (next: URLSearchParams) => void) {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      change(next);
      return next;
    });
  }
  const put = (key: string, value: string | null) => patch((next) => (value === null ? next.delete(key) : next.set(key, value)));

  // Every value comes from the address bar, so anything the server would refuse is dropped here.
  const idParam = (key: string) => {
    const raw = params.get(key);
    return raw !== null && UUID.test(raw) ? raw : null;
  };
  const view = params.get('view') === 'list' ? 'list' : 'board';
  const done = view === 'list' && params.get('done') === '1';
  const clientId = idParam('client');
  const rawAssignee = params.get('assignee');
  const assignee = rawAssignee === 'me' || rawAssignee === 'none' ? rawAssignee : idParam('assignee');
  const rawDue = params.get('due');
  const due = rawDue === 'overdue' || rawDue === 'soon' ? rawDue : null;
  const priority = TASK_PRIORITIES.find((p) => p === params.get('priority')) ?? null;
  const openTaskId = idParam('task');
  const creating = params.get('new') === '1' && can?.create === true;

  const [searchText, setSearchText] = useState(params.get('q') ?? '');
  const debounced = useDebouncedValue(searchText.trim(), 300);
  const search = debounced.length >= SEARCH_MIN ? debounced : '';
  useEffect(() => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (search) next.set('q', search);
        else next.delete('q');
        return next;
      },
      { replace: true },
    );
  }, [search, setParams]);

  // The client's name: from the picker or the link that led here, else from the firm's own client list.
  const [picked, setPicked] = useState<PickedClient | null>((location.state as TasksNavState | null)?.client ?? null);
  const known = picked !== null && picked.id === clientId;
  const lookup = useEngagements(clientId !== null && !known ? firmId : null, { status: 'active', page: 1, pageSize: 100 });
  const clientName = known ? picked.name : (lookup.data?.data.find((c) => c.companyId === clientId)?.companyName ?? t('tasks:filter.clientUnknown'));
  const client: PickedClient | null = clientId === null ? null : { id: clientId, name: clientName };

  const filters = useMemo<TaskFilters>(
    () => ({
      ...(clientId ? { companyId: clientId } : {}),
      ...(assignee ? { assignee } : {}),
      ...(due ? { due } : {}),
      ...(priority ? { priority } : {}),
      ...(search ? { search } : {}),
    }),
    [clientId, assignee, due, priority, search],
  );
  const filtering = Object.keys(filters).length > 0;

  const openTask = (id: string) => put('task', id);
  const closeDrawer = () =>
    patch((next) => {
      next.delete('task');
      next.delete('new');
    });
  const clearAll = () => {
    setSearchText('');
    patch((next) => FILTER_KEYS.forEach((key) => next.delete(key)));
  };
  // A card is a shortcut to one filter; pressing it again takes the filter off.
  const toggle = (key: 'assignee' | 'due', value: string) =>
    patch((next) => {
      const on = next.get(key) === value;
      next.delete('done');
      if (on) next.delete(key);
      else next.set(key, value);
    });

  const personName = (id: string) => people.data?.people.find((p) => p.id === id)?.name ?? t('tasks:filter.personUnknown');
  const assigneeOptions = [
    { value: ANY, label: t('tasks:filter.anyone') },
    { value: 'me', label: t('tasks:filter.me') },
    { value: 'none', label: t('tasks:unassigned') },
    ...(can?.assign ? (people.data?.people ?? []).map((p) => ({ value: p.id, label: p.name })) : []),
    ...(assignee && assignee !== 'me' && assignee !== 'none' && !(can?.assign && people.data?.people.some((p) => p.id === assignee)) ? [{ value: assignee, label: personName(assignee) }] : []),
  ];
  const chips = [
    ...(client ? [{ key: 'client', label: client.name, onRemove: () => put('client', null) }] : []),
    ...(assignee ? [{ key: 'assignee', label: assignee === 'me' ? t('tasks:filter.me') : assignee === 'none' ? t('tasks:unassigned') : personName(assignee), onRemove: () => put('assignee', null) }] : []),
    ...(due ? [{ key: 'due', label: t(`tasks:filter.due.${due}`, { days: TASK_DUE_SOON_DAYS }), onRemove: () => put('due', null) }] : []),
    ...(priority ? [{ key: 'priority', label: t(`tasks:priority.${priority}`), onRemove: () => put('priority', null) }] : []),
  ];

  const newButton = can?.create ? (
    <Button type="button" onClick={() => put('new', '1')}>
      <Plus aria-hidden="true" className="h-4 w-4" />
      {t('tasks:action.new')}
    </Button>
  ) : null;

  const cards = [
    { key: 'mine', icon: UserRound, value: counts?.mine, active: assignee === 'me', onClick: () => toggle('assignee', 'me') },
    { key: 'overdue', icon: AlarmClock, value: counts?.overdue, active: due === 'overdue', onClick: () => toggle('due', 'overdue') },
    { key: 'soon', icon: CalendarClock, value: counts?.dueSoon, active: due === 'soon', onClick: () => toggle('due', 'soon') },
    { key: 'unassigned', icon: UserRoundX, value: counts?.unassigned, active: assignee === 'none', onClick: () => toggle('assignee', 'none') },
  ] as const;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map((card) => (
          <StatCard
            key={card.key}
            label={t(`tasks:stat.${card.key}.label`)}
            description={t(`tasks:stat.${card.key}.hint`, { days: TASK_DUE_SOON_DAYS })}
            icon={card.icon}
            value={card.value ?? '—'}
            loading={!counts && !summary.isError}
            onClick={card.onClick}
            className={card.active ? ACTIVE_CARD : ''}
          />
        ))}
      </div>

      <FilterBar
        search={{ value: searchText, onChange: setSearchText, placeholder: t('tasks:filter.search') }}
        chips={chips}
        onClearAll={clearAll}
        actions={
          <>
            <SegmentedControl
              aria-label={t('tasks:view.label')}
              options={(['board', 'list'] as const).map((value) => ({ value, label: t(`tasks:view.${value}`) }))}
              value={view}
              onValueChange={(value) => put('view', value === 'list' ? 'list' : null)}
            />
            {newButton}
          </>
        }
      >
        <div className="w-56">
          <ClientPicker
            aria-label={t('tasks:filter.client')}
            firmId={firmId}
            value={client}
            clearable
            placeholder={t('tasks:filter.clientPlaceholder')}
            emptyText={t('tasks:form.clientEmpty')}
            onChange={(next) => {
              setPicked(next);
              put('client', next?.id ?? null);
            }}
          />
        </div>
        <div className="w-44">
          <Select aria-label={t('tasks:filter.assignee')} options={assigneeOptions} value={assignee ?? ANY} onValueChange={(value) => put('assignee', value === ANY ? null : value)} />
        </div>
        <div className="w-44">
          <Select
            aria-label={t('tasks:filter.priority')}
            options={[{ value: ANY, label: t('tasks:filter.anyPriority') }, ...TASK_PRIORITIES.map((value: TaskPriority) => ({ value, label: t(`tasks:priority.${value}`) }))]}
            value={priority ?? ANY}
            onValueChange={(value) => put('priority', value === ANY ? null : value)}
          />
        </div>
        {view === 'list' ? (
          <SegmentedControl
            aria-label={t('tasks:col.status')}
            options={[
              { value: 'open', label: t('tasks:filter.open') },
              { value: 'done', label: t('tasks:status.done') },
            ]}
            value={done ? 'done' : 'open'}
            onValueChange={(value) => put('done', value === 'done' ? '1' : null)}
          />
        ) : null}
      </FilterBar>

      {view === 'board' ? (
        <TaskBoard filters={filters} onOpen={openTask} />
      ) : (
        <TaskTable
          filters={filters}
          done={done}
          onOpen={openTask}
          emptyState={
            filtering ? (
              <EmptyState
                variant="search"
                title={t('tasks:empty.filtered')}
                action={
                  <Button type="button" variant="outline" onClick={clearAll}>
                    {t('common:actions.clearFilters')}
                  </Button>
                }
              />
            ) : (
              <EmptyState icon={ListTodo} title={t(done ? 'tasks:empty.done' : 'tasks:empty.open')} description={t('tasks:empty.hint')} action={newButton ?? undefined} />
            )
          }
        />
      )}

      {creating ? (
        <TaskDrawer key="new" taskId="new" initialClient={client} canAssign={can.assign} onClose={closeDrawer} />
      ) : openTaskId ? (
        <TaskDrawer key={openTaskId} taskId={openTaskId} canAssign={can?.assign === true} onClose={closeDrawer} />
      ) : null}
    </div>
  );
}
