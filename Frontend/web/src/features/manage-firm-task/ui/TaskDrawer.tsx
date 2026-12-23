import { TASK_NOTES_MAX, TASK_PRIORITIES, TASK_STATUSES, TASK_TITLE_MAX, TASK_TITLE_MIN } from '@books/shared';
import type { TaskPriority, TaskStatus, TaskView } from '@books/shared';
import { useState } from 'react';

import { TaskDiscussion } from './TaskDiscussion.js';
import { ClientPicker } from '../../../entities/engagement/index.js';
import type { PickedClient } from '../../../entities/engagement/index.js';
import { taskPeriodLabel, useTask, useTaskFirmId, useTaskPeople } from '../../../entities/firm-task/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { translateApiError, useTasksTranslation } from '../../../shared/i18n/index.js';
import { formatDateTime, isIsoDate, todayIso } from '../../../shared/lib/dates.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import {
  Alert,
  ApiErrorState,
  Button,
  Combobox,
  ConfirmDialog,
  Drawer,
  FormField,
  Input,
  SegmentedControl,
  Select,
  Skeleton,
  Textarea,
  toast,
} from '../../../shared/ui/index.js';
import { useTaskMutations } from '../model/useTaskMutations.js';
import type { TaskPatch } from '../model/useTaskMutations.js';

export interface TaskDrawerProps {
  /** A task id, or `new`. */
  taskId: string;
  /** The client a new task starts with. */
  initialClient?: PickedClient | null;
  /** The person may give work to others; otherwise a new task starts as their own. */
  canAssign: boolean;
  onClose: () => void;
}

/** Add a task, or see and change one. What cannot be changed by this person is shown, but disabled. */
export function TaskDrawer({ taskId, initialClient = null, canAssign, onClose }: TaskDrawerProps) {
  const { t } = useTasksTranslation();
  const isNew = taskId === 'new';
  const query = useTask(isNew ? null : taskId);

  if (isNew) return <TaskForm task={null} initialClient={initialClient} canAssign={canAssign} onClose={onClose} />;
  // The form keeps its own copy of the task; a newer version from the server starts it afresh.
  if (query.data) return <TaskForm key={`${query.data.id}:${query.data.version}`} task={query.data} initialClient={null} canAssign={query.data.can.assign} onClose={onClose} />;
  return (
    <Drawer open onOpenChange={(open) => !open && onClose()} title={t('tasks:form.editTitle')}>
      {query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('tasks:what.task')} />
      ) : (
        <div className="flex flex-col gap-4" aria-busy="true">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      )}
    </Drawer>
  );
}

interface TaskFormProps {
  task: TaskView | null;
  initialClient: PickedClient | null;
  canAssign: boolean;
  onClose: () => void;
}

function TaskForm({ task, initialClient, canAssign, onClose }: TaskFormProps) {
  const { t, i18n } = useTasksTranslation();
  const firmId = useTaskFirmId();
  const userId = useSessionStore((state) => state.user?.id ?? null);
  const { create, update, remove } = useTaskMutations();

  const [title, setTitle] = useState(task?.title ?? '');
  const [client, setClient] = useState<PickedClient | null>(task ? task.company : initialClient);
  const [assigneeId, setAssigneeId] = useState<string | null>(task ? (task.assignee?.id ?? null) : canAssign ? null : userId);
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'pending');
  const [dueOn, setDueOn] = useState(task?.dueOn ?? '');
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'normal');
  const [notes, setNotes] = useState(task?.notes ?? '');
  const [showProblems, setShowProblems] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const people = useTaskPeople(client?.id ?? null);
  const busy = create.isPending || update.isPending || remove.isPending;
  const canEdit = task === null || task.can.edit;
  const canChangeAssignee = task === null || task.can.assign || task.can.claim;
  // Taking an unassigned task makes it theirs, so its status can change in the same save.
  const canChangeStatus = task !== null && (task.can.changeStatus || (task.can.claim && assigneeId === userId));
  const canSave = canEdit || canChangeAssignee || canChangeStatus;

  const peopleOptions = (people.data?.people ?? []).map((p) => ({
    value: p.id,
    label: p.id === userId ? t('tasks:people.me', { name: p.name }) : p.name,
    hint: t('tasks:people.open', { count: p.openTasks }),
  }));
  // Someone who has since left the client or the firm still shows as the current assignee.
  if (task?.assignee && !peopleOptions.some((o) => o.value === task.assignee?.id)) {
    peopleOptions.unshift({ value: task.assignee.id, label: task.assignee.name, hint: '' });
  }

  const titleProblem = title.trim().length < TASK_TITLE_MIN || title.trim().length > TASK_TITLE_MAX;
  const dueChanged = (dueOn || null) !== (task?.dueOn ?? null);
  const dueProblem = dueChanged && dueOn !== '' && (!isIsoDate(dueOn) || dueOn < todayIso());

  function changeClient(next: PickedClient | null) {
    setClient(next);
    // Another client may not be open to the person chosen before; the user themselves can always reach a client they can pick.
    if (assigneeId !== userId) setAssigneeId(null);
  }

  async function submit() {
    setShowProblems(true);
    setError(null);
    if (titleProblem || dueProblem) return;
    try {
      if (task === null) {
        await create.mutateAsync({ title: title.trim(), notes: notes.trim(), priority, dueOn: dueOn || null, companyId: client?.id ?? null, assigneeId });
        toast({ tone: 'success', title: t('tasks:toast.created') });
      } else {
        const patch: TaskPatch = {
          ...(title.trim() !== task.title ? { title: title.trim() } : {}),
          ...(notes.trim() !== (task.notes ?? '') ? { notes: notes.trim() || null } : {}),
          ...(priority !== task.priority ? { priority } : {}),
          ...(dueChanged ? { dueOn: dueOn || null } : {}),
          ...(assigneeId !== (task.assignee?.id ?? null) ? { assigneeId } : {}),
          ...(status !== task.status ? { status } : {}),
        };
        if (Object.keys(patch).length > 0) {
          await update.mutateAsync({ task, patch });
          toast({ tone: 'success', title: t('tasks:toast.saved') });
        }
      }
      onClose();
    } catch (e) {
      // After a conflict the newer version replaces this form, so the message has to outlive it.
      if (e instanceof ApiError && e.reason === 'TASK_VERSION_CONFLICT') toast({ tone: 'danger', title: t('tasks:toast.conflict') });
      else setError(translateApiError(e));
    }
  }

  async function confirmDelete() {
    if (!task) return;
    try {
      await remove.mutateAsync(task.id);
      toast({ tone: 'success', title: t('tasks:toast.deleted') });
      onClose();
    } catch (e) {
      setConfirming(false);
      setError(translateApiError(e));
    }
  }

  return (
    <Drawer
      open
      onOpenChange={(open) => !open && !busy && onClose()}
      title={task ? t('tasks:form.editTitle') : t('tasks:form.newTitle')}
      description={task ? task.ref : t('tasks:form.newDescription')}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          {task?.can.delete ? (
            <Button type="button" variant="ghost" className="text-danger" disabled={busy} onClick={() => setConfirming(true)}>
              {t('tasks:action.delete')}
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
              {canSave ? t('common:actions.cancel') : t('common:actions.close')}
            </Button>
            {canSave ? (
              <Button type="button" loading={create.isPending || update.isPending} disabled={busy} onClick={() => void submit()}>
                {task ? t('common:actions.save') : t('tasks:action.create')}
              </Button>
            ) : null}
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {error ? <Alert tone="danger" title={error} /> : null}
        {task && !canEdit ? <p className="text-sm text-text-muted">{t('tasks:form.readOnly')}</p> : null}

        <FormField label={t('tasks:form.title')} required {...(showProblems && titleProblem ? { error: t('tasks:form.titleInvalid', { min: TASK_TITLE_MIN, max: TASK_TITLE_MAX }) } : {})}>
          <Input value={title} maxLength={TASK_TITLE_MAX} disabled={busy || !canEdit} placeholder={t('tasks:form.titlePlaceholder')} onChange={(e) => setTitle(e.target.value)} />
        </FormField>

        {task ? (
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-text-muted">{t('tasks:form.client')}</dt>
              <dd className="font-medium text-text">{task.company?.name ?? t('tasks:ownWork')}</dd>
            </div>
            {task.period ? (
              <div>
                <dt className="text-text-muted">{t('tasks:form.period')}</dt>
                <dd className="font-medium text-text">{taskPeriodLabel(task.period.frequency, task.period.start, i18n.language)}</dd>
              </div>
            ) : null}
          </dl>
        ) : (
          <FormField label={t('tasks:form.client')} hint={t('tasks:form.clientHint')}>
            <ClientPicker firmId={firmId} value={client} onChange={changeClient} clearable disabled={busy} placeholder={t('tasks:ownWork')} emptyText={t('tasks:form.clientEmpty')} />
          </FormField>
        )}

        {task ? (
          canChangeStatus ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-text">{t('tasks:form.status')}</span>
              <SegmentedControl
                aria-label={t('tasks:form.status')}
                options={TASK_STATUSES.map((value) => ({ value, label: t(`tasks:status.${value}`) }))}
                value={status}
                onValueChange={(value) => setStatus(value as TaskStatus)}
              />
            </div>
          ) : (
            <p className="text-sm text-text-muted">{t('tasks:form.statusIs', { status: t(`tasks:status.${task.status}`) })}</p>
          )
        ) : null}

        <FormField label={t('tasks:form.assignee')} hint={canAssign ? t('tasks:form.assigneeHint') : t('tasks:form.assigneeHintSelf')}>
          <Combobox
            options={peopleOptions}
            value={assigneeId}
            clearable
            disabled={busy || !canChangeAssignee}
            loading={people.isLoading}
            placeholder={t('tasks:unassigned')}
            emptyText={t('tasks:people.none')}
            onValueChange={setAssigneeId}
          />
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={t('tasks:form.due')} {...(showProblems && dueProblem ? { error: t('tasks:form.duePast') } : {})}>
            <Input type="date" value={dueOn} disabled={busy || !canEdit} onChange={(e) => setDueOn(e.target.value)} />
          </FormField>
          <FormField label={t('tasks:form.priority')}>
            <Select
              value={priority}
              disabled={busy || !canEdit}
              options={TASK_PRIORITIES.map((value) => ({ value, label: t(`tasks:priority.${value}`) }))}
              onValueChange={(value) => setPriority(value as TaskPriority)}
            />
          </FormField>
        </div>

        <FormField label={t('tasks:form.notes')} hint={t('tasks:form.notesHint')}>
          <Textarea value={notes} rows={4} maxLength={TASK_NOTES_MAX} disabled={busy || !canEdit} onChange={(e) => setNotes(e.target.value)} />
        </FormField>

        {task ? (
          <p className="text-xs text-text-muted">
            {t('tasks:form.createdBy', { name: task.createdBy.name, when: formatDateTime(task.createdAt) })}
            {task.completedAt ? ` ${t('tasks:form.completed', { when: formatDateTime(task.completedAt) })}` : ''}
          </p>
        ) : null}
        {task ? <TaskDiscussion taskId={task.id} /> : null}
      </div>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        tone="danger"
        title={t('tasks:delete.title')}
        description={task?.period ? t('tasks:delete.repeatingBody') : t('tasks:delete.body')}
        confirmLabel={t('tasks:action.delete')}
        pending={remove.isPending}
        onConfirm={confirmDelete}
      />
    </Drawer>
  );
}
