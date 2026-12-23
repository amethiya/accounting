import {
  createTaskBody,
  type CreateTaskBody,
  type TaskClientsQuery,
  type TaskClientsResponse,
  type TaskListQuery,
  type TaskListResponse,
  type TaskPeopleResponse,
  type TaskSummaryView,
  type TaskView,
  type UpdateTaskBody,
} from '@books/shared';
import type { PoolClient } from 'pg';

import * as repo from './tasks.repository.js';
import type { TaskRow, TaskScope, TasksCtx } from './tasks.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import { recordOn } from '../audit/audit.service.js';
import * as requestsPractice from '../client-requests/client-requests.practice.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import * as reviewQueue from '../review/review.queue.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-2601 / T-2603 - an accounting firm's own work list. Who sees what: firm-wide people see everything, everyone else sees
 * the clients they are assigned to plus the firm's own work they made or were given. Who does what (PRD section 2.2):
 * managers (`tasks.approve`) give work to others and change any task; everyone else works on their own tasks, may take an
 * unassigned one, and can change the details only of tasks they created. Nothing here touches a client's books.
 */

export async function buildCtx(input: { client: PoolClient; userId: string; tenancy: TenancyContext; ip?: string; requestId?: string }): Promise<TasksCtx> {
  const { tenancy } = input;
  if (tenancy.scopeType !== 'ca_firm' || !tenancy.scopeId || tenancy.caFirmId !== tenancy.scopeId) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const keys = await rbacService.getEffectivePermissions(input.userId, 'ca_firm', tenancy.scopeId);
  return {
    client: input.client,
    userId: input.userId,
    firmId: tenancy.scopeId,
    permissions: new Set(keys),
    firmWide: await tenancyService.hasFirmWideReach(input.client, input.userId, tenancy.scopeId),
    ...(input.ip !== undefined ? { ip: input.ip } : {}),
    ...(input.requestId !== undefined ? { requestId: input.requestId } : {}),
  };
}

const CLIENTS_ALL = 100_000;
const has = (ctx: TasksCtx, key: PermissionKey): boolean => ctx.permissions.has(key);

export function requireKey(ctx: TasksCtx, key: PermissionKey): void {
  if (!has(ctx, key)) throw new AppError('RBAC_PERMISSION_MISSING', { permission: key });
}

export const scopeOf = (ctx: TasksCtx): TaskScope => ({ firmId: ctx.firmId, userId: ctx.userId, firmWide: ctx.firmWide });
export const canManageRules = (ctx: TasksCtx): boolean => ctx.firmWide && has(ctx, 'tasks.approve');

// --------------------------------------------------------------- authority

export function rightsOn(ctx: TasksCtx, row: TaskRow): TaskView['can'] {
  const editKey = has(ctx, 'tasks.edit');
  const manager = editKey && has(ctx, 'tasks.approve');
  const mine = row.assignee?.id === ctx.userId;
  const creator = row.createdBy.id === ctx.userId;
  const edit = manager || (editKey && creator);
  return {
    edit,
    changeStatus: edit || (editKey && mine),
    assign: manager,
    claim: editKey && (row.assignee === null || mine),
    delete: has(ctx, 'tasks.delete') && edit,
  };
}

const viewOf = (ctx: TasksCtx, row: TaskRow): TaskView => {
  const { seq, ...rest } = row;
  return { ...rest, ref: `T-${seq}`, can: rightsOn(ctx, row) };
};

/** The assignee must be in the firm, able to work on tasks, and able to reach the client. */
async function assertAssignable(ctx: TasksCtx, userId: string, companyId: string | null): Promise<void> {
  const person = (await tenancyService.listFirmPeople(ctx.client, ctx.firmId, 'tasks.edit')).find((x) => x.userId === userId);
  if (!person || (companyId !== null && !person.firmWide && !person.companyIds.includes(companyId))) throw new AppError('TASK_ASSIGNEE_INVALID');
}

export async function audit(ctx: TasksCtx, action: string, entityType: 'firm_task' | 'firm_task_rule', entityId: string, summary: Record<string, unknown>): Promise<void> {
  await recordOn(
    ctx.client,
    { action, scopeType: 'ca_firm', scopeId: ctx.firmId, entityType, entityId, summary },
    { userId: ctx.userId, ...(ctx.ip !== undefined ? { ip: ctx.ip } : {}), ...(ctx.requestId !== undefined ? { requestId: ctx.requestId } : {}) },
  );
}

// ------------------------------------------------------------------- reads

const pageOf = (total: number, pageSize: number): number => Math.max(1, Math.ceil(total / pageSize));

export async function list(ctx: TasksCtx, q: TaskListQuery): Promise<TaskListResponse> {
  requireKey(ctx, 'tasks.view');
  const { page, pageSize, sort, status, companyId, assignee, due, priority, search } = q;
  const { rows, total } = await repo.list(
    ctx.client,
    scopeOf(ctx),
    {
      ...(status ? { status } : {}),
      ...(companyId ? { companyId } : {}),
      ...(assignee ? { assignee } : {}),
      ...(due ? { due } : {}),
      ...(priority ? { priority } : {}),
      ...(search ? { search } : {}),
    },
    sort,
    page,
    pageSize,
  );
  return { data: rows.map((r) => viewOf(ctx, r)), page, pageSize, total, totalPages: pageOf(total, pageSize) };
}

export async function summary(ctx: TasksCtx): Promise<TaskSummaryView> {
  requireKey(ctx, 'tasks.view');
  return {
    ...(await repo.summary(ctx.client, scopeOf(ctx))),
    can: { create: has(ctx, 'tasks.create'), assign: has(ctx, 'tasks.create') && has(ctx, 'tasks.approve'), manageRepeating: canManageRules(ctx) },
  };
}

/** T-2731: open work by the week it is due; week -1 is late work. */
export async function openByWeek(ctx: TasksCtx, weeks: number): Promise<Map<number, number>> {
  requireKey(ctx, 'tasks.view');
  return new Map((await repo.openByWeek(ctx.client, scopeOf(ctx), weeks)).map((r) => [r.week, r.count]));
}

/** T-2731: open work per person. Only someone who gives work to others sees other people's (as in `people`), else `null`. */
export async function openByPerson(ctx: TasksCtx) {
  requireKey(ctx, 'tasks.view');
  return has(ctx, 'tasks.approve') ? repo.openByPerson(ctx.client, scopeOf(ctx)) : null;
}

export async function load(ctx: TasksCtx, id: string, forUpdate = false): Promise<TaskRow> {
  const row = await repo.findVisible(ctx.client, scopeOf(ctx), id, forUpdate);
  if (!row) throw new AppError('TASK_NOT_FOUND');
  return row;
}

export async function get(ctx: TasksCtx, id: string): Promise<TaskView> {
  requireKey(ctx, 'tasks.view');
  return viewOf(ctx, await load(ctx, id));
}

/** Who a task can go to, optionally for one client. Someone who cannot give work to others sees only themselves. */
export async function people(ctx: TasksCtx, companyId: string | undefined): Promise<TaskPeopleResponse> {
  requireKey(ctx, 'tasks.view');
  if (companyId && !(await repo.isReachableClient(ctx.client, scopeOf(ctx), companyId))) throw new AppError('TASK_CLIENT_INVALID');
  const all = await tenancyService.listFirmPeople(ctx.client, ctx.firmId, 'tasks.edit');
  const open = await repo.openByAssignee(ctx.client, scopeOf(ctx));
  return {
    people: all
      .filter((x) => (has(ctx, 'tasks.approve') || x.userId === ctx.userId) && (!companyId || x.firmWide || x.companyIds.includes(companyId)))
      .map((x) => ({ id: x.userId, name: x.fullName, openTasks: open.get(x.userId) ?? 0 })),
  };
}

// ------------------------------------------------------------------ writes

export async function create(ctx: TasksCtx, input: CreateTaskBody): Promise<TaskView> {
  requireKey(ctx, 'tasks.view');
  requireKey(ctx, 'tasks.create');
  const body = createTaskBody.parse(input);
  const companyId = body.companyId ?? null;
  const assigneeId = body.assigneeId ?? null;
  const dueOn = body.dueOn ?? null;

  if (companyId !== null && !(await repo.isReachableClient(ctx.client, scopeOf(ctx), companyId))) throw new AppError('TASK_CLIENT_INVALID');
  if (dueOn !== null && dueOn < (await repo.today(ctx.client))) throw new AppError('TASK_DUE_DATE_PAST');
  if (assigneeId !== null) {
    if (assigneeId !== ctx.userId && !has(ctx, 'tasks.approve')) throw new AppError('TASK_ASSIGN_NOT_ALLOWED');
    await assertAssignable(ctx, assigneeId, companyId);
  }

  await repo.lockNumbering(ctx.client, ctx.firmId);
  const id = await repo.insert(ctx.client, {
    firmId: ctx.firmId,
    companyId,
    title: body.title,
    notes: body.notes || null,
    priority: body.priority,
    dueOn,
    assigneeId,
    createdBy: ctx.userId,
  });
  const row = await load(ctx, id);
  await audit(ctx, AUDIT_ACTIONS.FIRM_TASK_CREATED, 'firm_task', id, {
    ref: `T-${row.seq}`,
    title: row.title,
    client: row.company?.name ?? null,
    dueOn: row.dueOn,
    assignee: row.assignee?.name ?? null,
  });
  return viewOf(ctx, row);
}

export async function update(ctx: TasksCtx, id: string, body: UpdateTaskBody): Promise<TaskView> {
  requireKey(ctx, 'tasks.view');
  requireKey(ctx, 'tasks.edit');
  const row = await load(ctx, id, true);
  const can = rightsOn(ctx, row);
  const before: repo.TaskPatch = { title: row.title, notes: row.notes, priority: row.priority, dueOn: row.dueOn, assigneeId: row.assignee?.id ?? null, status: row.status };
  const next: repo.TaskPatch = {
    title: body.title ?? before.title,
    notes: body.notes !== undefined ? body.notes || null : before.notes,
    priority: body.priority ?? before.priority,
    dueOn: body.dueOn !== undefined ? body.dueOn : before.dueOn,
    assigneeId: body.assigneeId !== undefined ? body.assigneeId : before.assigneeId,
    status: body.status ?? before.status,
  };

  const changed = (k: keyof repo.TaskPatch): boolean => next[k] !== before[k];
  if ((changed('title') || changed('notes') || changed('priority') || changed('dueOn')) && !can.edit) throw new AppError('TASK_NOT_ALLOWED');
  if (changed('assigneeId')) {
    const claimOrRelease = can.claim && (next.assigneeId === ctx.userId || next.assigneeId === null);
    if (!can.assign && !claimOrRelease) throw new AppError('TASK_ASSIGN_NOT_ALLOWED');
  }
  if (changed('status') && !can.changeStatus && !(can.claim && next.assigneeId === ctx.userId)) throw new AppError('TASK_NOT_ALLOWED');
  if (row.version !== body.expectedVersion) throw new AppError('TASK_VERSION_CONFLICT');
  if (changed('dueOn') && next.dueOn !== null && next.dueOn < (await repo.today(ctx.client))) throw new AppError('TASK_DUE_DATE_PAST');
  if (changed('assigneeId') && next.assigneeId !== null) await assertAssignable(ctx, next.assigneeId, row.company?.id ?? null);

  await repo.update(ctx.client, ctx.firmId, id, ctx.userId, next);
  // Letting go of the firm's own work can hide it from the person who let go, so the reply is read firm-wide.
  const fresh = (await repo.findVisible(ctx.client, { ...scopeOf(ctx), firmWide: true }, id))!;
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of ['title', 'priority', 'dueOn', 'status'] as const) if (changed(k)) changes[k] = { from: before[k], to: next[k] };
  if (changed('assigneeId')) changes.assignee = { from: row.assignee?.name ?? null, to: fresh.assignee?.name ?? null };
  await audit(ctx, AUDIT_ACTIONS.FIRM_TASK_UPDATED, 'firm_task', id, { ref: `T-${row.seq}`, title: fresh.title, changes, ...(changed('notes') ? { changedFields: ['notes'] } : {}) });
  return viewOf(ctx, fresh);
}

export async function remove(ctx: TasksCtx, id: string): Promise<void> {
  requireKey(ctx, 'tasks.view');
  requireKey(ctx, 'tasks.delete');
  const row = await load(ctx, id, true);
  if (!rightsOn(ctx, row).delete) throw new AppError('TASK_NOT_ALLOWED');
  await repo.softDelete(ctx.client, ctx.firmId, id, ctx.userId);
  await audit(ctx, AUDIT_ACTIONS.FIRM_TASK_DELETED, 'firm_task', id, { ref: `T-${row.seq}`, title: row.title, client: row.company?.name ?? null });
}

// ------------------------------------------------------------ every client (T-2603)

/** One row per reachable client. Task figures are ours; review and request counts come from the modules that own them. */
export async function clients(ctx: TasksCtx, tenancy: TenancyContext, q: TaskClientsQuery): Promise<TaskClientsResponse> {
  requireKey(ctx, 'tasks.view');
  const scope = scopeOf(ctx);
  const { rows, total } = await repo.listClients(ctx.client, scope, {
    show: q.show,
    sort: q.sort,
    page: q.page,
    pageSize: q.pageSize,
    ...(q.search ? { search: q.search } : {}),
  });
  const totals = await repo.clientTotals(ctx.client, scope);

  const base = { client: ctx.client, userId: ctx.userId, tenancy };
  const facet = await requestsPractice.clients(await requestsPractice.buildCtx(base));
  const requests = new Map(facet.clients.map((c) => [c.companyId, c.waitingOnClient + c.waitingOnPractice]));
  let review: Map<string, number> | null = null;
  if (has(ctx, 'company.view')) {
    const ageing = await reviewQueue.queueAgeing(await reviewQueue.buildQueueCtx(base));
    review = new Map(ageing.byClient.map((c) => [c.companyId, c.submitted]));
  }
  return {
    data: rows.map((r) => ({
      ...r,
      toReview: review ? (review.get(r.company.id) ?? 0) : null,
      // The facet lists only clients with open requests; when it was cut short, an absent client is unknown, not zero.
      openRequests: requests.get(r.company.id) ?? (facet.truncated ? null : 0),
    })),
    page: q.page,
    pageSize: q.pageSize,
    total,
    totalPages: pageOf(total, q.pageSize),
    totals,
  };
}

/** Task figures of every client the caller can reach, whatever the firm's size (T-2621). */
export async function clientFigures(ctx: TasksCtx): Promise<repo.ClientTaskRow[]> {
  requireKey(ctx, 'tasks.view');
  return (await repo.listClients(ctx.client, scopeOf(ctx), { show: 'all', sort: 'name', page: 1, pageSize: CLIENTS_ALL })).rows;
}
