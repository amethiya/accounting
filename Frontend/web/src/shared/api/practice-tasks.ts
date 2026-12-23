import {
  taskClientsResponse,
  taskDiscussionView,
  taskListResponse,
  taskPeopleResponse,
  taskRuleListResponse,
  taskRuleSavedResponse,
  taskSummaryView,
  taskView,
} from '@books/shared';
import type {
  CreateTaskBody,
  CreateTaskRuleBody,
  TaskClientsQuery,
  TaskClientsResponse,
  TaskDiscussionView,
  TaskListQuery,
  TaskListResponse,
  TaskPeopleResponse,
  TaskRuleListResponse,
  TaskRuleSavedResponse,
  TaskSummaryView,
  TaskView,
  UpdateTaskBody,
  UpdateTaskRuleBody,
  UpdateTaskStepBody,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch } from './client.js';
import type { ActingContext } from '../model/session.store.js';

/**
 * The firm's own tasks (T-2601 to T-2603, consumed by T-2611 to T-2613). Every call names its firm explicitly, like the
 * other practice reads, so a request never leaks into whatever context the store holds when it is sent. Checked against
 * the shared schemas in dev builds only.
 */

const BASE = '/practice/tasks';
const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) throw new Error(`shared/api/practice-tasks.ts: ${what} did not match the shared schema: ${result.error.message}`);
  }
  return raw as z.infer<S>;
}

function withQuery(path: string, query: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

const firmActing = (firmId: string): ActingContext => ({ kind: 'scope', scopeType: 'ca_firm', scopeId: firmId });

export type TaskListParams = Partial<TaskListQuery>;
export type TaskClientsParams = Partial<TaskClientsQuery>;

export const practiceTaskKeys = {
  all: (firmId: string) => ['practice', 'tasks', firmId] as const,
  list: (firmId: string, params: object) => ['practice', 'tasks', firmId, 'list', params] as const,
  one: (firmId: string, id: string) => ['practice', 'tasks', firmId, 'one', id] as const,
  discussion: (firmId: string, id: string) => ['practice', 'tasks', firmId, 'discussion', id] as const,
  summary: (firmId: string) => ['practice', 'tasks', firmId, 'summary'] as const,
  people: (firmId: string, companyId: string | null) => ['practice', 'tasks', firmId, 'people', companyId] as const,
  clients: (firmId: string, params: object) => ['practice', 'tasks', firmId, 'clients', params] as const,
  rules: (firmId: string) => ['practice', 'tasks', firmId, 'rules'] as const,
};

export async function listTasks(firmId: string, params: TaskListParams, signal?: AbortSignal): Promise<TaskListResponse> {
  const raw = await apiFetch<unknown>(withQuery(BASE, params), { acting: firmActing(firmId), signal });
  return checked(taskListResponse, raw, 'GET /practice/tasks');
}

export async function getTask(firmId: string, id: string, signal?: AbortSignal): Promise<TaskView> {
  const raw = await apiFetch<unknown>(`${BASE}/${id}`, { acting: firmActing(firmId), signal });
  return checked(taskView, raw, 'GET /practice/tasks/:id');
}

export async function getTaskSummary(firmId: string, signal?: AbortSignal): Promise<TaskSummaryView> {
  const raw = await apiFetch<unknown>(`${BASE}/summary`, { acting: firmActing(firmId), signal });
  return checked(taskSummaryView, raw, 'GET /practice/tasks/summary');
}

/** Who a task can go to; with a client, only people who can reach that client. */
export async function listTaskPeople(firmId: string, companyId: string | null, signal?: AbortSignal): Promise<TaskPeopleResponse> {
  const raw = await apiFetch<unknown>(withQuery(`${BASE}/people`, { companyId }), { acting: firmActing(firmId), signal });
  return checked(taskPeopleResponse, raw, 'GET /practice/tasks/people');
}

export async function listTaskClients(firmId: string, params: TaskClientsParams, signal?: AbortSignal): Promise<TaskClientsResponse> {
  const raw = await apiFetch<unknown>(withQuery(`${BASE}/clients`, params), { acting: firmActing(firmId), signal });
  return checked(taskClientsResponse, raw, 'GET /practice/tasks/clients');
}

export async function createTask(firmId: string, body: CreateTaskBody): Promise<TaskView> {
  return checked(taskView, await apiFetch<unknown>(BASE, { acting: firmActing(firmId), method: 'POST', body }), 'POST /practice/tasks');
}

export async function updateTask(firmId: string, id: string, body: UpdateTaskBody): Promise<TaskView> {
  return checked(taskView, await apiFetch<unknown>(`${BASE}/${id}`, { acting: firmActing(firmId), method: 'PUT', body }), 'PUT /practice/tasks/:id');
}

export async function deleteTask(firmId: string, id: string): Promise<void> {
  await apiFetch<unknown>(`${BASE}/${id}`, { acting: firmActing(firmId), method: 'DELETE' });
}

export async function listTaskRules(firmId: string, signal?: AbortSignal): Promise<TaskRuleListResponse> {
  const raw = await apiFetch<unknown>(`${BASE}/rules`, { acting: firmActing(firmId), signal });
  return checked(taskRuleListResponse, raw, 'GET /practice/tasks/rules');
}

export async function createTaskRule(firmId: string, body: CreateTaskRuleBody): Promise<TaskRuleSavedResponse> {
  return checked(taskRuleSavedResponse, await apiFetch<unknown>(`${BASE}/rules`, { acting: firmActing(firmId), method: 'POST', body }), 'POST /practice/tasks/rules');
}

export async function updateTaskRule(firmId: string, id: string, body: UpdateTaskRuleBody): Promise<TaskRuleSavedResponse> {
  return checked(taskRuleSavedResponse, await apiFetch<unknown>(`${BASE}/rules/${id}`, { acting: firmActing(firmId), method: 'PUT', body }), 'PUT /practice/tasks/rules/:id');
}

export async function deleteTaskRule(firmId: string, id: string): Promise<void> {
  await apiFetch<unknown>(`${BASE}/rules/${id}`, { acting: firmActing(firmId), method: 'DELETE' });
}

/** Steps and comments (T-5804). Every write answers with the whole list again. */
async function discussionCall(firmId: string, id: string, path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', body?: object, signal?: AbortSignal): Promise<TaskDiscussionView> {
  const raw = await apiFetch<unknown>(`${BASE}/${id}/${path}`, { acting: firmActing(firmId), method, ...(body ? { body } : {}), signal });
  return checked(taskDiscussionView, raw, `${method} /practice/tasks/:id/${path}`);
}
export const getTaskDiscussion = (firmId: string, id: string, signal?: AbortSignal) => discussionCall(firmId, id, 'discussion', 'GET', undefined, signal);
export const addTaskStep = (firmId: string, id: string, title: string) => discussionCall(firmId, id, 'steps', 'POST', { title });
export const updateTaskStep = (firmId: string, id: string, stepId: string, body: UpdateTaskStepBody) => discussionCall(firmId, id, `steps/${stepId}`, 'PUT', body);
export const removeTaskStep = (firmId: string, id: string, stepId: string) => discussionCall(firmId, id, `steps/${stepId}`, 'DELETE');
export const addTaskComment = (firmId: string, id: string, body: string) => discussionCall(firmId, id, 'comments', 'POST', { body });
export const updateTaskComment = (firmId: string, id: string, commentId: string, body: string) => discussionCall(firmId, id, `comments/${commentId}`, 'PUT', { body });
export const removeTaskComment = (firmId: string, id: string, commentId: string) => discussionCall(firmId, id, `comments/${commentId}`, 'DELETE');
