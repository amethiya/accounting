import { TASK_NOTES_MAX, TASK_PRIORITIES, TASK_STATUSES, TASK_TITLE_MAX, TASK_TITLE_MIN } from '@books/shared';
import type { TaskView } from '@books/shared';
import { useState } from 'react';

import { AssigneePicker } from './AssigneePicker.js';
import { TaskDiscussion } from './TaskDiscussion.js';
import { ClientPicker } from '../../../entities/engagement/index.js';
import type { PickedClient } from '../../../entities/engagement/index.js';
import { taskPeriodLabel, useTask, useTaskFirmId } from '../../../entities/firm-task/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { translateApiError, useTasksTranslation } from '../../../shared/i18n/index.js';
import { formatDateTime, todayIso } from '../../../shared/lib/dates.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import { ApiErrorState, Button, CardSkeleton, ConfirmDialog, Drawer, Form, FormActions, Skeleton, toast } from '../../../shared/ui/index.js';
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
          <CardSkeleton className="h-28" />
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
  const { t } = useTasksTranslation();
  const firmId = useTaskFirmId();
  const userId = useSessionStore((state) => state.user?.id ?? null);
  const { create, update, remove } = useTaskMutations();
  const [confirming, setConfirming] = useState(false);

  const initialValues = {
    title: task?.title ?? '',
    client: task ? task.company : initialClient,
    status: task?.status ?? 'pending',
    assigneeId: task ? (task.assignee?.id ?? null) : canAssign ? null : userId,
    dueOn: task?.dueOn ?? '',
    priority: task?.priority ?? 'normal',
    notes: task?.notes ?? '',
  };
  type Values = typeof initialValues;

  const canEdit = task === null || task.can.edit;
  const canChangeAssignee = task === null || task.can.assign || task.can.claim;
  // Taking an unassigned task makes it theirs, so its status can change in the same save.
  const canChangeStatus = (v: Values) => task !== null && (task.can.changeStatus || (task.can.claim && v.assigneeId === userId));

  async function save(values: Values) {
    const { client, priority, assigneeId, status } = values;
    const title = values.title.trim();
    const notes = values.notes.trim();
    const dueOn = values.dueOn || null;
    try {
      if (task === null) {
        await create.mutateAsync({ title, notes, priority, dueOn, companyId: client?.id ?? null, assigneeId });
        toast({ tone: 'success', title: t('tasks:toast.created') });
      } else {
        const patch: TaskPatch = {
          ...(title !== task.title ? { title } : {}),
          ...(notes !== (task.notes ?? '') ? { notes: notes || null } : {}),
          ...(priority !== task.priority ? { priority } : {}),
          ...(dueOn !== task.dueOn ? { dueOn } : {}),
          ...(assigneeId !== (task.assignee?.id ?? null) ? { assigneeId } : {}),
          ...(status !== task.status ? { status } : {}),
        };
        if (Object.keys(patch).length > 0) {
          await update.mutateAsync({ task, patch });
          toast({ tone: 'success', title: t('tasks:toast.saved') });
        }
      }
    } catch (error) {
      if (!(error instanceof ApiError && error.reason === 'TASK_VERSION_CONFLICT')) throw error;
      // After a conflict the newer version replaces this form, so the message has to outlive it.
      toast({ tone: 'danger', title: t('tasks:toast.conflict') });
      return;
    }
    onClose();
  }

  async function confirmDelete() {
    if (!task) return;
    try {
      await remove.mutateAsync(task.id);
      toast({ tone: 'success', title: t('tasks:toast.deleted') });
      onClose();
    } catch (e) {
      setConfirming(false);
      toast({ tone: 'danger', title: translateApiError(e) });
    }
  }

  const titleInvalid = t('tasks:form.titleInvalid', { min: TASK_TITLE_MIN, max: TASK_TITLE_MAX });
  return (
    <Drawer
      open
      onOpenChange={onClose}
      title={task ? t('tasks:form.editTitle') : t('tasks:form.newTitle')}
      description={task ? task.ref : t('tasks:form.newDescription')}
    >
      <Form
        onCancel={onClose}
        initialValues={initialValues}
        // Another client may not be open to the person chosen before; the user themselves can always reach a client they can pick.
        derive={(patch, now) => ('client' in patch && now.assigneeId !== userId ? { ...patch, assigneeId: null } : patch)}
        onSubmit={(_, { values }) => save(values)}
        notice={
          task ? (
            <>
              {canEdit ? null : <p className="text-sm text-text-muted">{t('tasks:form.readOnly')}</p>}
              <TaskFacts task={task} />
            </>
          ) : null
        }
        fields={[
          {
            name: 'title',
            type: 'text',
            wide: true,
            label: t('tasks:form.title'),
            placeholder: t('tasks:form.titlePlaceholder'),
            disabled: !canEdit,
            required: titleInvalid,
            validation: { minLength: TASK_TITLE_MIN, maxLength: TASK_TITLE_MAX, message: titleInvalid },
          },
          {
            name: 'client',
            type: 'custom',
            wide: true,
            label: t('tasks:form.client'),
            hint: t('tasks:form.clientHint'),
            show: () => task === null,
            render: ({ value, onChange }) => (
              <ClientPicker firmId={firmId} value={value as PickedClient | null} onChange={onChange} clearable placeholder={t('tasks:ownWork')} emptyText={t('tasks:form.clientEmpty')} />
            ),
          },
          {
            name: 'status',
            type: 'segmented',
            wide: true,
            label: t('tasks:form.status'),
            show: () => task !== null,
            disabled: (v) => !canChangeStatus(v),
            options: TASK_STATUSES.map((value) => ({ value, label: t(`tasks:status.${value}`) })),
          },
          {
            name: 'assigneeId',
            type: 'custom',
            wide: true,
            label: t('tasks:form.assignee'),
            hint: canAssign ? t('tasks:form.assigneeHint') : t('tasks:form.assigneeHintSelf'),
            disabled: !canChangeAssignee,
            render: ({ value, onChange, values, disabled }) => (
              <AssigneePicker companyId={values.client?.id ?? null} current={task?.assignee ?? null} value={value as string | null} onChange={onChange} disabled={disabled} />
            ),
          },
          {
            name: 'dueOn',
            type: 'date',
            label: t('tasks:form.due'),
            disabled: !canEdit,
            // A date already on the task may stay in the past; a new one may not.
            validation: { custom: (value) => (value !== '' && value !== initialValues.dueOn && String(value) < todayIso() ? t('tasks:form.duePast') : undefined) },
          },
          {
            name: 'priority',
            type: 'select',
            label: t('tasks:form.priority'),
            disabled: !canEdit,
            options: TASK_PRIORITIES.map((value) => ({ value, label: t(`tasks:priority.${value}`) })),
          },
          { name: 'notes', type: 'textarea', rows: 4, label: t('tasks:form.notes'), hint: t('tasks:form.notesHint'), disabled: !canEdit, validation: { maxLength: TASK_NOTES_MAX } },
        ]}
        actions={({ values, busy, cancel }) => {
          const canSave = canEdit || canChangeAssignee || canChangeStatus(values);
          return (
            <FormActions
              className={task ? '-mx-4 sm:-mx-6' : '-mx-4 -mb-4 sm:-mx-6'}
              start={
                task?.can.delete ? (
                  <Button type="button" variant="ghost" className="text-danger" disabled={busy} onClick={() => setConfirming(true)}>
                    {t('tasks:action.delete')}
                  </Button>
                ) : null
              }
              end={
                <>
                  <Button type="button" variant="secondary" disabled={busy} onClick={cancel}>
                    {canSave ? t('common:actions.cancel') : t('common:actions.close')}
                  </Button>
                  {canSave ? (
                    <Button type="submit" loading={busy}>
                      {task ? t('common:actions.save') : t('tasks:action.create')}
                    </Button>
                  ) : null}
                </>
              }
            />
          );
        }}
      >
        {() =>
          task ? (
            <p className="text-xs text-text-muted">
              {t('tasks:form.createdBy', { name: task.createdBy.name, when: formatDateTime(task.createdAt) })}
              {task.completedAt ? ` ${t('tasks:form.completed', { when: formatDateTime(task.completedAt) })}` : ''}
            </p>
          ) : null
        }
      </Form>
      {/* Outside the form: steps and comments save by themselves and have forms of their own. */}
      {task ? (
        <div className="mt-6">
          <TaskDiscussion taskId={task.id} />
        </div>
      ) : null}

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

/** What nobody can change on a saved task: its client and, for repeating work, the period it is for. */
function TaskFacts({ task }: { task: TaskView }) {
  const { t, i18n } = useTasksTranslation();
  return (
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
  );
}
