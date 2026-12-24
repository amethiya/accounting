import type {
  FollowUpBody,
  FollowUpCloseBody,
  FollowUpListQuery,
  FollowUpSummary,
  FollowUpUpdateBody,
  FollowUpView,
  OutstandingSide,
} from '@books/shared';

import * as repository from './reports.followups.repository.js';
import { SIDE_EDIT_KEY, SIDE_VIEW_KEY, requireKeys } from './reports.payment.access.js';
import { partyNames, refOf, requireParty, userRefs } from './reports.payment.parties.js';
import * as reportsRepository from './reports.repository.js';
import type { ReportCaller, ReportCtx } from './reports.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import { getUserBasics } from '../auth/auth.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import type { ScopeRef } from '../rbac/rbac.service.js';

/**
 * T-1712 follow-ups: in-app "call Sharma on Friday about INV-B" items with an assignee, a due date and a version.
 * Receivable ones need `sales.*` keys, payable ones `purchase.*` (D8); the declared route key is the write key and
 * the rest are checked here. A follow-up is closed (done or cancelled), never deleted.
 */

const writeKeys = (side: OutstandingSide) => [SIDE_EDIT_KEY[side], 'reports.view', SIDE_VIEW_KEY[side]] as const;

/** The sides this caller may see (D8): a side whose view key they lack is filtered out. */
function visibleSides(caller: ReportCaller): OutstandingSide[] {
  return (['receivable', 'payable'] as const).filter((s) => caller.permissions.has(SIDE_VIEW_KEY[s]));
}

async function toViews(ctx: ReportCtx, rows: repository.FollowUpRow[]): Promise<FollowUpView[]> {
  const today = await reportsRepository.today(ctx.client);
  const names = await partyNames(ctx.client, ctx.companyId, rows.map((r) => r.partyId));
  const people = await userRefs(rows.flatMap((r) => [r.assignedTo, r.createdBy, ...(r.closedBy ? [r.closedBy] : [])]));
  return rows.map((r) => ({
    id: r.id,
    partyId: r.partyId,
    partyName: names.get(r.partyId) ?? '',
    side: r.side,
    dueOn: r.dueOn,
    note: r.note,
    assignedTo: refOf(people, r.assignedTo),
    status: r.status,
    closedAt: r.closedAt ? r.closedAt.toISOString() : null,
    closedBy: r.closedBy ? refOf(people, r.closedBy) : null,
    version: r.version,
    createdBy: refOf(people, r.createdBy),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    overdue: r.status === 'open' && r.dueOn < today,
  }));
}

/**
 * D8: the assignee must be an active person who holds `reports.view` in this company: through a role at the
 * company, or at the scope that admits the caller (a CA firm's staff). The caller themselves always qualifies:
 * they just passed the same check.
 */
async function assertAssignee(ctx: ReportCtx, tenancy: TenancyContext, userId: string): Promise<void> {
  if (userId === ctx.actor.userId) return;
  const invalid = new AppError('PAYMENT_FOLLOW_UP_ASSIGNEE_INVALID');
  const [person] = await getUserBasics([userId]);
  if (!person || person.status !== 'active') throw invalid;
  const scopes: ScopeRef[] = [{ scopeType: 'company', scopeId: ctx.companyId }];
  const via = tenancy.via;
  if (via && via.scopeType !== 'company' && via.scopeType !== 'platform') scopes.push({ scopeType: via.scopeType, scopeId: via.scopeId });
  for (const scope of scopes) {
    const assignments = await rbacService.listAssignmentsAt(ctx.client, scope, userId);
    if (assignments.some((a) => a.permissionKeys.includes('reports.view'))) return;
  }
  throw invalid;
}

async function load(ctx: ReportCtx, side: OutstandingSide, id: string, lock = false): Promise<repository.FollowUpRow> {
  const row = await repository.findOnSide(ctx.client, ctx.companyId, side, id, lock);
  if (!row) throw new AppError('PAYMENT_FOLLOW_UP_NOT_FOUND');
  return row;
}

const auditOf = (ctx: ReportCtx, action: string, row: repository.FollowUpRow, extra: Record<string, unknown> = {}) =>
  recordOn(
    ctx.client,
    {
      action,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'payment_follow_up',
      entityId: row.id,
      summary: { side: row.side, partyId: row.partyId, dueOn: row.dueOn, ...extra },
    },
    ctx.actor,
  );

/** `POST /payment-tracking/{receivables,payables}/follow-ups`. */
export async function create(ctx: ReportCtx, caller: ReportCaller, tenancy: TenancyContext, side: OutstandingSide, body: FollowUpBody): Promise<FollowUpView> {
  requireKeys(caller, writeKeys(side));
  await requireParty(ctx.client, ctx.companyId, body.partyId, side);
  await assertAssignee(ctx, tenancy, body.assignedTo);
  const row = await repository.insert(ctx.client, {
    companyId: ctx.companyId,
    partyId: body.partyId,
    side,
    dueOn: body.dueOn,
    note: body.note,
    assignedTo: body.assignedTo,
    createdBy: ctx.actor.userId,
  });
  await auditOf(ctx, AUDIT_ACTIONS.PAYMENT_FOLLOW_UP_CREATED, row, { assignedTo: row.assignedTo });
  return (await toViews(ctx, [row]))[0]!;
}

/** Closed rows are final; then the version must match (the row is locked, so the check and the write cannot interleave). */
function assertEditable(row: repository.FollowUpRow, expectedVersion: number): void {
  if (row.status !== 'open') throw new AppError('PAYMENT_FOLLOW_UP_STATE_INVALID', { status: row.status });
  if (row.version !== expectedVersion) throw new AppError('PAYMENT_FOLLOW_UP_VERSION_CONFLICT');
}

/** `PUT /payment-tracking/{receivables,payables}/follow-ups/:id`. */
export async function update(
  ctx: ReportCtx,
  caller: ReportCaller,
  tenancy: TenancyContext,
  side: OutstandingSide,
  id: string,
  body: FollowUpUpdateBody,
): Promise<FollowUpView> {
  requireKeys(caller, writeKeys(side));
  const current = await load(ctx, side, id, true);
  assertEditable(current, body.expectedVersion);
  if (body.assignedTo !== undefined && body.assignedTo !== current.assignedTo) await assertAssignee(ctx, tenancy, body.assignedTo);
  const row = await repository.update(ctx.client, ctx.companyId, id, body.expectedVersion, body);
  if (!row) throw new AppError('PAYMENT_FOLLOW_UP_VERSION_CONFLICT');
  const changed = (['dueOn', 'note', 'assignedTo'] as const).filter((k) => body[k] !== undefined);
  await auditOf(ctx, AUDIT_ACTIONS.PAYMENT_FOLLOW_UP_UPDATED, row, { changedFields: changed });
  return (await toViews(ctx, [row]))[0]!;
}

/** `POST /payment-tracking/{receivables,payables}/follow-ups/:id/close`. */
export async function close(ctx: ReportCtx, caller: ReportCaller, side: OutstandingSide, id: string, body: FollowUpCloseBody): Promise<FollowUpView> {
  requireKeys(caller, writeKeys(side));
  const current = await load(ctx, side, id, true);
  assertEditable(current, body.expectedVersion);
  const row = await repository.close(ctx.client, ctx.companyId, id, body.expectedVersion, body.outcome, ctx.actor.userId);
  if (!row) throw new AppError('PAYMENT_FOLLOW_UP_VERSION_CONFLICT');
  await auditOf(ctx, AUDIT_ACTIONS.PAYMENT_FOLLOW_UP_CLOSED, row, { outcome: body.outcome });
  return (await toViews(ctx, [row]))[0]!;
}

/** `GET /payment-tracking/follow-ups`: `reports.view` plus at least one side's view key; other sides are filtered out. */
export async function list(ctx: ReportCtx, caller: ReportCaller, q: FollowUpListQuery) {
  requireKeys(caller, ['reports.view']);
  const visible = visibleSides(caller);
  if (visible.length === 0) requireKeys(caller, ['sales.view']);
  const sides = q.side ? visible.filter((s) => s === q.side) : visible;
  const empty = { data: [], page: q.page, pageSize: q.pageSize, total: 0, totalPages: 1 };
  if (sides.length === 0) return empty;
  const { rows, total } = await repository.list(
    ctx.client,
    ctx.companyId,
    {
      sides,
      status: q.status,
      assignedTo: q.assignedTo === 'me' ? caller.userId : q.assignedTo,
      dueBy: q.dueBy,
      partyId: q.partyId,
    },
    q.page,
    q.pageSize,
  );
  return { data: await toViews(ctx, rows), page: q.page, pageSize: q.pageSize, total, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) };
}

/** `GET /payment-tracking/follow-ups/summary` (D9): the badge counts, over the sides the caller may see. */
export async function summary(ctx: ReportCtx, caller: ReportCaller): Promise<FollowUpSummary> {
  requireKeys(caller, ['reports.view']);
  const sides = visibleSides(caller);
  if (sides.length === 0) return { dueToday: 0, overdue: 0, assignedToMeDue: 0 };
  const today = await reportsRepository.today(ctx.client);
  return repository.summary(ctx.client, ctx.companyId, sides, caller.userId, today);
}

/** T-2601: open follow-ups due in `from`..`to` with the party's name, for the daily due-date check (no caller, company session). */
export async function listDueForAlert(
  client: ReportCtx['client'],
  companyId: string,
  from: string,
  to: string,
): Promise<{ id: string; dueOn: string; assignedTo: string; partyName: string }[]> {
  const rows = await repository.listOpenDueBetween(client, companyId, from, to);
  const names = await partyNames(client, companyId, rows.map((r) => r.partyId));
  return rows.map((r) => ({ id: r.id, dueOn: r.dueOn, assignedTo: r.assignedTo, partyName: names.get(r.partyId) ?? '' }));
}
