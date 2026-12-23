import { TASK_COMMENT_MAX, TASK_STEP_MAX, TASK_STEPS_MAX } from '@books/shared';
import type { TaskCommentView, TaskDiscussionView, TaskStepView } from '@books/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { addTaskComment, addTaskStep, removeTaskComment, removeTaskStep, updateTaskComment, updateTaskStep } from '../../../shared/api/practice-tasks.js';
import { translateApiError, useTasksTranslation } from '../../../shared/i18n/index.js';
import { formatDateTime } from '../../../shared/lib/dates.js';
import { Alert, ApiErrorState, Button, Checkbox, Input, Skeleton, Textarea } from '../../../shared/ui/index.js';
import { useTaskDiscussion } from '../model/useTaskDiscussion.js';
import type { DiscussionChange } from '../model/useTaskDiscussion.js';

/** Runs one change; true when it was saved. */
type Run = (change: DiscussionChange) => Promise<boolean>;

/** The smaller steps of a task and what people say about it. Both save at once, apart from the form above them. */
export function TaskDiscussion({ taskId }: { taskId: string }) {
  const { t } = useTasksTranslation();
  const { query, change } = useTaskDiscussion(taskId);
  const [error, setError] = useState<string | null>(null);

  const run: Run = async (next) => {
    setError(null);
    try {
      await change.mutateAsync(next);
      return true;
    } catch (e) {
      setError(translateApiError(e));
      return false;
    }
  };

  if (query.isError && !query.data) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('tasks:what.discussion')} />;
  if (!query.data) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton className="h-6 w-full" />
        <Skeleton className="h-6 w-full" />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6 border-t border-border pt-4">
      {error ? <Alert tone="danger" title={error} /> : null}
      <Steps taskId={taskId} data={query.data} busy={change.isPending} run={run} />
      <Comments taskId={taskId} data={query.data} busy={change.isPending} run={run} />
    </div>
  );
}

interface PartProps {
  taskId: string;
  data: TaskDiscussionView;
  busy: boolean;
  run: Run;
}

function Steps({ taskId, data, busy, run }: PartProps) {
  const { t } = useTasksTranslation();
  const [title, setTitle] = useState('');
  const done = data.steps.filter((s) => s.done).length;
  if (data.steps.length === 0 && !data.can.steps) return null;

  async function add() {
    const text = title.trim();
    if (text && (await run((firm) => addTaskStep(firm, taskId, text)))) setTitle('');
  }
  return (
    <section aria-label={t('tasks:steps.title')} className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-text">
        {t('tasks:steps.title')}
        {data.steps.length > 0 ? <span className="font-normal text-text-muted"> · {t('tasks:steps.progress', { done, total: data.steps.length })}</span> : null}
      </h3>
      {data.steps.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {data.steps.map((step) => (
            <Step key={step.id} step={step} taskId={taskId} canChange={data.can.steps} busy={busy} run={run} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-text-muted">{t('tasks:steps.empty')}</p>
      )}
      {data.can.steps && data.steps.length < TASK_STEPS_MAX ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <Input aria-label={t('tasks:steps.new')} value={title} maxLength={TASK_STEP_MAX} placeholder={t('tasks:steps.placeholder')} onChange={(e) => setTitle(e.target.value)} />
          <Button type="submit" variant="outline" disabled={busy || !title.trim()}>
            <Plus aria-hidden="true" className="h-4 w-4" />
            {t('tasks:steps.add')}
          </Button>
        </form>
      ) : null}
    </section>
  );
}

function Step({ step, taskId, canChange, busy, run }: { step: TaskStepView; taskId: string; canChange: boolean; busy: boolean; run: Run }) {
  const { t } = useTasksTranslation();
  return (
    <li className="flex items-start justify-between gap-2">
      <Checkbox
        checked={step.done}
        disabled={!canChange || busy}
        label={<span className={step.done ? 'break-words text-text-muted line-through' : 'break-words'}>{step.title}</span>}
        hint={step.doneBy && step.doneAt ? t('tasks:steps.doneBy', { name: step.doneBy.name, when: formatDateTime(step.doneAt) }) : undefined}
        onChange={(e) => {
          const done = e.target.checked;
          void run((firm) => updateTaskStep(firm, taskId, step.id, { done }));
        }}
      />
      {canChange ? (
        <Button type="button" variant="ghost" size="sm" disabled={busy} aria-label={t('tasks:steps.remove', { title: step.title })} onClick={() => void run((firm) => removeTaskStep(firm, taskId, step.id))}>
          <Trash2 aria-hidden="true" className="h-4 w-4" />
        </Button>
      ) : null}
    </li>
  );
}

function Comments({ taskId, data, busy, run }: PartProps) {
  const { t } = useTasksTranslation();
  const [body, setBody] = useState('');

  async function send() {
    const text = body.trim();
    if (text && (await run((firm) => addTaskComment(firm, taskId, text)))) setBody('');
  }
  return (
    <section aria-label={t('tasks:comments.title')} className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold text-text">
        {t('tasks:comments.title')}
        {data.comments.length > 0 ? <span className="font-normal text-text-muted"> · {data.comments.length}</span> : null}
      </h3>
      {data.comments.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {data.comments.map((comment) => (
            <Comment key={comment.id} comment={comment} taskId={taskId} busy={busy} run={run} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-text-muted">{t('tasks:comments.empty')}</p>
      )}
      {data.can.comment ? (
        <form
          className="flex flex-col items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <Textarea aria-label={t('tasks:comments.new')} value={body} rows={2} maxLength={TASK_COMMENT_MAX} placeholder={t('tasks:comments.placeholder')} onChange={(e) => setBody(e.target.value)} />
          <Button type="submit" variant="outline" disabled={busy || !body.trim()}>
            {t('tasks:comments.add')}
          </Button>
        </form>
      ) : null}
    </section>
  );
}

function Comment({ comment, taskId, busy, run }: { comment: TaskCommentView; taskId: string; busy: boolean; run: Run }) {
  const { t } = useTasksTranslation();
  const [draft, setDraft] = useState<string | null>(null);

  async function save() {
    const text = (draft ?? '').trim();
    if (text && (await run((firm) => updateTaskComment(firm, taskId, comment.id, text)))) setDraft(null);
  }
  return (
    <li className="flex flex-col gap-1 rounded-md border border-border bg-surface-muted p-3">
      <p className="text-xs text-text-muted">
        <span className="font-medium text-text">{comment.author.name}</span> · {formatDateTime(comment.createdAt)}
        {comment.editedAt ? ` · ${t('tasks:comments.edited')}` : ''}
      </p>
      {draft === null ? (
        <p className="whitespace-pre-wrap break-words text-sm text-text">{comment.body}</p>
      ) : (
        <Textarea aria-label={t('tasks:comments.editLabel')} value={draft} rows={2} maxLength={TASK_COMMENT_MAX} autoFocus onChange={(e) => setDraft(e.target.value)} />
      )}
      <div className="flex justify-end gap-1">
        {draft !== null ? (
          <>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setDraft(null)}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={busy || !draft.trim()} onClick={() => void save()}>
              {t('tasks:comments.save')}
            </Button>
          </>
        ) : (
          <>
            {comment.can.edit ? (
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setDraft(comment.body)}>
                {t('tasks:comments.edit')}
              </Button>
            ) : null}
            {comment.can.delete ? (
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void run((firm) => removeTaskComment(firm, taskId, comment.id))}>
                {t('tasks:comments.remove')}
              </Button>
            ) : null}
          </>
        )}
      </div>
    </li>
  );
}
