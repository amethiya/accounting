import { TASK_COMMENTS_MAX, TASK_STEPS_MAX, type TaskDiscussionView, type UpdateTaskStepBody } from '@books/shared';

import * as repo from './tasks.discussion.repository.js';
import { audit, load, requireKey, rightsOn } from './tasks.service.js';
import type { TaskRow, TasksCtx } from './tasks.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';

/**
 * T-5804 - the steps and comments of one firm task. Whoever may change the task's status works its steps; anyone who works on
 * tasks and can see this one may comment. A comment is changed only by its author, and removed by its author or a manager.
 * Neither moves the task's own version, so a tick never makes someone else's open form stale.
 */

async function viewOf(ctx: TasksCtx, task: TaskRow): Promise<TaskDiscussionView> {
  const rights = rightsOn(ctx, task);
  const works = ctx.permissions.has('tasks.edit');
  const steps = await repo.listSteps(ctx.client, ctx.firmId, task.id);
  const comments = await repo.listComments(ctx.client, ctx.firmId, task.id);
  return {
    steps: steps.map((s) => ({ ...s, done: s.doneAt !== null })),
    comments: comments.map((c) => {
      const mine = works && c.author.id === ctx.userId;
      return { ...c, can: { edit: mine, delete: mine || rights.assign } };
    }),
    can: { steps: rights.changeStatus, comment: works },
  };
}

export async function get(ctx: TasksCtx, id: string): Promise<TaskDiscussionView> {
  requireKey(ctx, 'tasks.view');
  return viewOf(ctx, await load(ctx, id));
}

/** The task, locked, once the person is known to be allowed to work on tasks at all. */
async function open(ctx: TasksCtx, id: string): Promise<TaskRow> {
  requireKey(ctx, 'tasks.view');
  requireKey(ctx, 'tasks.edit');
  return load(ctx, id, true);
}

async function openForSteps(ctx: TasksCtx, id: string): Promise<TaskRow> {
  const task = await open(ctx, id);
  if (!rightsOn(ctx, task).changeStatus) throw new AppError('TASK_NOT_ALLOWED');
  return task;
}

const refOf = (task: TaskRow): { ref: string; title: string } => ({ ref: `T-${task.seq}`, title: task.title });

async function findStep(ctx: TasksCtx, taskId: string, stepId: string): Promise<repo.StepRow> {
  const step = (await repo.listSteps(ctx.client, ctx.firmId, taskId)).find((s) => s.id === stepId);
  if (!step) throw new AppError('TASK_STEP_NOT_FOUND');
  return step;
}

export async function addStep(ctx: TasksCtx, id: string, title: string): Promise<TaskDiscussionView> {
  const task = await openForSteps(ctx, id);
  if (task.steps.total >= TASK_STEPS_MAX) throw new AppError('TASK_STEP_LIMIT', { max: TASK_STEPS_MAX });
  await repo.insertStep(ctx.client, ctx.firmId, id, title, ctx.userId);
  await audit(ctx, AUDIT_ACTIONS.FIRM_TASK_STEP_ADDED, 'firm_task', id, { ...refOf(task), step: title });
  return viewOf(ctx, task);
}

export async function updateStep(ctx: TasksCtx, id: string, stepId: string, body: UpdateTaskStepBody): Promise<TaskDiscussionView> {
  const task = await openForSteps(ctx, id);
  const step = await findStep(ctx, id, stepId);
  const before = { step: step.title, done: step.doneAt !== null };
  const next = { step: body.title ?? before.step, done: body.done ?? before.done };
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of ['step', 'done'] as const) if (next[k] !== before[k]) changes[k] = { from: before[k], to: next[k] };
  if (Object.keys(changes).length > 0) {
    await repo.updateStep(ctx.client, ctx.firmId, stepId, next.step, next.done, ctx.userId);
    await audit(ctx, AUDIT_ACTIONS.FIRM_TASK_STEP_UPDATED, 'firm_task', id, { ...refOf(task), step: next.step, changes });
  }
  return viewOf(ctx, task);
}

export async function removeStep(ctx: TasksCtx, id: string, stepId: string): Promise<TaskDiscussionView> {
  const task = await openForSteps(ctx, id);
  const step = await findStep(ctx, id, stepId);
  await repo.removeStep(ctx.client, ctx.firmId, stepId);
  await audit(ctx, AUDIT_ACTIONS.FIRM_TASK_STEP_DELETED, 'firm_task', id, { ...refOf(task), step: step.title });
  return viewOf(ctx, task);
}

async function findComment(ctx: TasksCtx, taskId: string, commentId: string): Promise<repo.CommentRow> {
  const comment = (await repo.listComments(ctx.client, ctx.firmId, taskId)).find((c) => c.id === commentId);
  if (!comment) throw new AppError('TASK_COMMENT_NOT_FOUND');
  return comment;
}

export async function addComment(ctx: TasksCtx, id: string, body: string): Promise<TaskDiscussionView> {
  const task = await open(ctx, id);
  if (task.comments >= TASK_COMMENTS_MAX) throw new AppError('TASK_COMMENT_LIMIT', { max: TASK_COMMENTS_MAX });
  await repo.insertComment(ctx.client, ctx.firmId, id, body, ctx.userId);
  await audit(ctx, AUDIT_ACTIONS.FIRM_TASK_COMMENT_ADDED, 'firm_task', id, refOf(task));
  return viewOf(ctx, task);
}

export async function updateComment(ctx: TasksCtx, id: string, commentId: string, body: string): Promise<TaskDiscussionView> {
  const task = await open(ctx, id);
  const comment = await findComment(ctx, id, commentId);
  if (comment.author.id !== ctx.userId) throw new AppError('TASK_COMMENT_NOT_ALLOWED');
  if (comment.body !== body) {
    await repo.updateComment(ctx.client, ctx.firmId, commentId, body);
    await audit(ctx, AUDIT_ACTIONS.FIRM_TASK_COMMENT_UPDATED, 'firm_task', id, refOf(task));
  }
  return viewOf(ctx, task);
}

export async function removeComment(ctx: TasksCtx, id: string, commentId: string): Promise<TaskDiscussionView> {
  const task = await open(ctx, id);
  const comment = await findComment(ctx, id, commentId);
  if (comment.author.id !== ctx.userId && !rightsOn(ctx, task).assign) throw new AppError('TASK_COMMENT_NOT_ALLOWED');
  await repo.removeComment(ctx.client, ctx.firmId, commentId, ctx.userId);
  await audit(ctx, AUDIT_ACTIONS.FIRM_TASK_COMMENT_DELETED, 'firm_task', id, { ...refOf(task), author: comment.author.name });
  return viewOf(ctx, task);
}
