import {
  CLIENT_HOME_TOP_REQUESTS_MAX,
  type ClientActivityItem,
  type ClientHomeRequests,
  type ClientRequestCapabilities,
  type ClientRequestCountsView,
  type ClientRequestDetailView,
  type ClientRequestFileView,
  type ClientRequestListQuery,
  type ClientRequestMessageView,
  type ClientRequestSide,
  type ClientRequestSummaryView,
  type CreateClientRequestBody,
  type Paginated,
  type ReplyClientRequestBody,
  type TransitionClientRequestBody,
  type UpdateClientRequestBody,
} from '@books/shared';
import type { PoolClient } from 'pg';

import { emitClientRequestEvent } from './client-requests.events.js';
import * as filesRepo from './client-requests.files.repository.js';
import { canSeeLink, resolveLink, visibleLinkTypes } from './client-requests.links.js';
import * as repo from './client-requests.repository.js';
import type { ClientRequestCtx, ClientRequestDomainEvent, ClientRequestRow } from './client-requests.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import { recordOn } from '../audit/audit.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import { shapeActors } from '../review/review.read.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-1801 - client requests: voucher queries, document requests and client questions between a company and its
 * accounting firm. Status (`open` / `resolved` / `cancelled`) and whose turn it is (`waitingOn`) are separate.
 * Keys are the existing `tasks.*` ones (Q-ROLE-04 A); the side of the caller comes from the admitting assignment
 * (D3), never from the client. Nothing here touches the books.
 */

// ------------------------------------------------------------------ context

export async function buildCtx(input: {
  client: PoolClient;
  companyId: string;
  userId: string;
  ip?: string;
  requestId?: string;
  tenancy: TenancyContext;
}): Promise<ClientRequestCtx> {
  const via = input.tenancy.via;
  if (!via) throw new AppError('CLIENT_REQUEST_SIDE_INVALID');
  const keys = await rbacService.getEffectivePermissions(input.userId, via.scopeType, via.scopeId);
  return {
    client: input.client,
    companyId: input.companyId,
    actor: {
      userId: input.userId,
      ...(input.ip !== undefined ? { ip: input.ip } : {}),
      ...(input.requestId !== undefined ? { requestId: input.requestId } : {}),
    },
    via,
    permissions: new Set(keys),
  };
}

/** D3: `ca_firm` admission is the practice side, `company` the client side; platform and partner are neither. */
export function sideOf(ctx: ClientRequestCtx): ClientRequestSide {
  if (ctx.via.scopeType === 'ca_firm') return 'practice';
  if (ctx.via.scopeType === 'company') return 'client';
  throw new AppError('CLIENT_REQUEST_SIDE_INVALID');
}

const has = (ctx: ClientRequestCtx, key: PermissionKey): boolean => ctx.permissions.has(key);

export function requireKey(ctx: ClientRequestCtx, key: PermissionKey): void {
  if (!has(ctx, key)) throw new AppError('RBAC_PERMISSION_MISSING', { permission: key });
}

/** For the file store (T-2601): which linked items' requests the caller may see. */
export { visibleLinkTypes };

export const other = (side: ClientRequestSide): ClientRequestSide => (side === 'client' ? 'practice' : 'client');
export const refOf = (row: Pick<ClientRequestRow, 'seq'>): string => `REQ-${row.seq}`;

// ------------------------------------------------------------- authority

/** The raising side, and the creator or a holder of `tasks.delete`, may edit or cancel (D4). */
function isRaiser(ctx: ClientRequestCtx, side: ClientRequestSide, row: ClientRequestRow): boolean {
  return side === row.raisedSide && (row.createdBy === ctx.actor.userId || has(ctx, 'tasks.delete'));
}

function capabilitiesOf(ctx: ClientRequestCtx, side: ClientRequestSide, row: ClientRequestRow): ClientRequestCapabilities {
  const open = row.status === 'open';
  const edit = has(ctx, 'tasks.edit');
  const canReply = open && edit;
  const raiser = open && edit && isRaiser(ctx, side, row);
  return {
    canReply,
    canReplyInternal: canReply && side === 'practice',
    canResolve: open && edit && (side === 'practice' || row.kind === 'question'),
    canCancel: raiser,
    canReopen: row.status === 'resolved' && side === 'practice' && edit,
    canEdit: raiser,
    canAttach: canReply,
  };
}

// --------------------------------------------------------------------- views

/** One batch for a page: who raised each request is looked up once, never per row. */
async function summariesOf(ctx: ClientRequestCtx, side: ClientRequestSide, rows: ClientRequestRow[]): Promise<ClientRequestSummaryView[]> {
  const raised = await repo.listRaisedEvents(ctx.client, ctx.companyId, rows.map((r) => r.id));
  const raisedBy = new Map(raised.map((e) => [e.requestId, e]));
  const refFor = (r: ClientRequestRow) => {
    const e = raisedBy.get(r.id);
    return e
      ? { userId: e.authorId, viaType: e.viaType, viaId: e.viaId }
      : { userId: r.createdBy, viaType: r.raisedSide === 'practice' ? 'ca_firm' : 'company', viaId: r.raisedSide === 'practice' ? r.caFirmId : r.companyId };
  };
  const actor = await shapeActors(ctx, rows.map(refFor));
  return rows.map((r) => ({
    id: r.id,
    ref: refOf(r),
    kind: r.kind,
    status: r.status,
    waitingOn: r.waitingOn,
    title: r.title,
    priority: r.priority,
    dueOn: r.dueOn,
    overdue: r.overdue,
    periodLabel: r.periodLabel,
    link: r.linkType !== null && r.linkId !== null ? { type: r.linkType, id: r.linkId, summary: r.linkedSummary } : null,
    raisedBy: actor(refFor(r)),
    raisedSide: r.raisedSide,
    createdAt: r.createdAt,
    lastActivityAt: side === 'practice' ? r.lastMessageAt : r.lastSharedMessageAt,
    messageCount: side === 'practice' ? r.allMessageCount : r.sharedMessageCount,
    fileCount: r.fileCount,
    version: r.version,
  }));
}

/** T-1802: files shaped for the caller (a client sees the firm, not the person - the `reviewActor` rule). */
export async function toFileViews(ctx: ClientRequestCtx, rows: filesRepo.FileRow[]): Promise<ClientRequestFileView[]> {
  const actor = await shapeActors(ctx, rows.map((f) => ({ userId: f.uploadedBy, viaType: f.viaType, viaId: f.viaId })));
  return rows.map((f) => ({
    id: f.id,
    messageId: f.messageId,
    fileName: f.fileName,
    contentType: f.contentType,
    sizeBytes: f.sizeBytes,
    uploadedBy: actor({ userId: f.uploadedBy, viaType: f.viaType, viaId: f.viaId }),
    createdAt: f.createdAt,
    removed: f.deletedAt !== null,
  }));
}

export async function detailOf(ctx: ClientRequestCtx, side: ClientRequestSide, row: ClientRequestRow): Promise<ClientRequestDetailView> {
  const rows = await repo.listMessages(ctx.client, ctx.companyId, row.id, side === 'practice');
  const actor = await shapeActors(ctx, rows.map((m) => ({ userId: m.authorId, viaType: m.viaType, viaId: m.viaId })));
  const fileViews = await toFileViews(ctx, await filesRepo.listForRequest(ctx.client, ctx.companyId, row.id, side === 'practice'));
  const filesByMessage = new Map<string, ClientRequestFileView[]>();
  for (const f of fileViews) filesByMessage.set(f.messageId, [...(filesByMessage.get(f.messageId) ?? []), f]);
  const messages: ClientRequestMessageView[] = rows.map((m) => ({
    id: m.id,
    kind: m.kind,
    ...(m.event ? { event: m.event } : {}),
    visibility: m.visibility,
    body: m.body,
    author: actor({ userId: m.authorId, viaType: m.viaType, viaId: m.viaId }),
    side: m.authorSide,
    at: m.at,
    files: filesByMessage.get(m.id) ?? [],
  }));
  const [request] = await summariesOf(ctx, side, [row]);
  return { request: request!, messages, capabilities: capabilitiesOf(ctx, side, row) };
}

/** D6: a request linked to an item the caller cannot view does not exist for them. */
export async function loadVisible(ctx: ClientRequestCtx, id: string, forUpdate = false): Promise<ClientRequestRow> {
  const row = await repo.findById(ctx.client, ctx.companyId, id, forUpdate);
  if (!row || !canSeeLink(ctx, row.linkType)) throw new AppError('CLIENT_REQUEST_NOT_FOUND');
  return row;
}

// --------------------------------------------------------------------- audit

async function audit(ctx: ClientRequestCtx, action: string, row: ClientRequestRow, status: string, extra: Record<string, string | number | boolean> = {}): Promise<void> {
  // Never a message body (D14): bodies may hold personal data.
  await recordOn(
    ctx.client,
    {
      action,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'client_request',
      entityId: row.id,
      summary: { ref: refOf(row), kind: row.kind, status, ...extra },
    },
    { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
  );
}

export function announce(ctx: ClientRequestCtx, kind: ClientRequestDomainEvent['kind'], requestId: string, side: ClientRequestSide): void {
  emitClientRequestEvent(ctx.client, { kind, companyId: ctx.companyId, requestId, side });
}

// --------------------------------------------------------------------- reads

export async function list(ctx: ClientRequestCtx, q: ClientRequestListQuery): Promise<Paginated<ClientRequestSummaryView>> {
  const side = sideOf(ctx);
  requireKey(ctx, 'tasks.view');
  const filter: repo.ListFilter = {
    visibleLinkTypes: visibleLinkTypes(ctx),
    statuses: q.status?.length ? q.status : ['open'],
    ...(q.kind?.length ? { kinds: q.kind } : {}),
    ...(q.waitingOn ? { waitingOn: q.waitingOn === 'me' ? side : q.waitingOn } : {}),
    ...(q.overdue ? { overdue: true } : {}),
    ...(q.search ? { search: q.search } : {}),
  };
  const { rows, total } = await repo.list(ctx.client, ctx.companyId, filter, q.sort, side === 'practice', q.page, q.pageSize);
  return { data: await summariesOf(ctx, side, rows), page: q.page, pageSize: q.pageSize, total, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) };
}

export async function counts(ctx: ClientRequestCtx): Promise<ClientRequestCountsView> {
  const side = sideOf(ctx);
  requireKey(ctx, 'tasks.view');
  return repo.counts(ctx.client, ctx.companyId, visibleLinkTypes(ctx), side);
}

export async function get(ctx: ClientRequestCtx, id: string): Promise<ClientRequestDetailView> {
  const side = sideOf(ctx);
  requireKey(ctx, 'tasks.view');
  return detailOf(ctx, side, await loadVisible(ctx, id));
}

// -------------------------------------------------------------------- writes

export async function create(ctx: ClientRequestCtx, body: CreateClientRequestBody): Promise<ClientRequestDetailView> {
  const side = sideOf(ctx);
  requireKey(ctx, 'tasks.view');
  requireKey(ctx, 'tasks.create');

  // D4: the firm raises queries and document requests; the client raises questions only (Q-CP-01 A, D15).
  if (side === 'practice' ? body.kind === 'question' : body.kind !== 'question') {
    throw new AppError('CLIENT_REQUEST_KIND_NOT_ALLOWED', { kind: body.kind, side });
  }

  let caFirmId: string;
  if (side === 'practice') {
    caFirmId = ctx.via.scopeId!;
  } else {
    // Q-CP-01 A: the one branch to remove for option B. A question goes to the managing firm, if there is one.
    const managing = await tenancyService.getManagingEngagement(ctx.client, ctx.companyId);
    if (!managing) throw new AppError('CLIENT_REQUEST_NO_FIRM');
    caFirmId = managing.caFirmId;
  }

  if (body.dueOn !== undefined && body.dueOn < (await repo.today(ctx.client))) throw new AppError('CLIENT_REQUEST_DUE_DATE_PAST');

  if (body.kind === 'document' && body.link) throw new AppError('CLIENT_REQUEST_LINK_INVALID', { reason: 'not_allowed_for_kind' });
  const linkedSummary = body.link ? await resolveLink(ctx, body.link) : null;

  await repo.lockNumbering(ctx.client, ctx.companyId);
  const seq = await repo.nextSeq(ctx.client, ctx.companyId);
  const id = await repo.insertRequest(ctx.client, {
    companyId: ctx.companyId,
    seq,
    kind: body.kind,
    waitingOn: other(side),
    raisedSide: side,
    caFirmId,
    title: body.title,
    priority: body.priority ?? 'normal',
    dueOn: body.dueOn ?? null,
    periodLabel: body.periodLabel ?? null,
    linkType: body.link?.type ?? null,
    linkId: body.link?.id ?? null,
    linkedSummary,
    createdBy: ctx.actor.userId,
  });

  const author = { companyId: ctx.companyId, requestId: id, authorId: ctx.actor.userId, authorSide: side, viaType: ctx.via.scopeType, viaId: ctx.via.scopeId } as const;
  await repo.insertMessage(ctx.client, { ...author, kind: 'event', event: 'raised', visibility: 'shared', body: null });
  await repo.insertMessage(ctx.client, { ...author, kind: 'message', event: null, visibility: 'shared', body: body.body });
  await repo.patch(ctx.client, ctx.companyId, id, { sharedActivity: { side, countsAsMessage: true }, bumpVersion: false });

  const row = (await repo.findById(ctx.client, ctx.companyId, id))!;
  await audit(ctx, AUDIT_ACTIONS.CLIENT_REQUEST_RAISED, row, 'open');
  announce(ctx, 'raised', id, side);
  return detailOf(ctx, side, row);
}

export async function update(ctx: ClientRequestCtx, id: string, body: UpdateClientRequestBody): Promise<ClientRequestSummaryView> {
  const side = sideOf(ctx);
  requireKey(ctx, 'tasks.view');
  requireKey(ctx, 'tasks.edit');
  const row = await loadVisible(ctx, id, true);
  if (!isRaiser(ctx, side, row)) throw new AppError('CLIENT_REQUEST_NOT_RAISER');
  if (row.status !== 'open') throw new AppError('CLIENT_REQUEST_STATE_INVALID', { status: row.status });
  if (row.version !== body.expectedVersion) throw new AppError('CLIENT_REQUEST_VERSION_CONFLICT');
  if (typeof body.dueOn === 'string' && body.dueOn < (await repo.today(ctx.client))) throw new AppError('CLIENT_REQUEST_DUE_DATE_PAST');

  await repo.patch(ctx.client, ctx.companyId, id, {
    ...(body.title !== undefined ? { title: body.title } : {}),
    ...(body.priority !== undefined ? { priority: body.priority } : {}),
    ...(body.dueOn !== undefined ? { dueOn: body.dueOn } : {}),
    bumpVersion: true,
  });
  const fresh = (await repo.findById(ctx.client, ctx.companyId, id))!;
  await audit(ctx, AUDIT_ACTIONS.CLIENT_REQUEST_UPDATED, fresh, fresh.status);
  const [view] = await summariesOf(ctx, side, [fresh]);
  return view!;
}

export async function reply(ctx: ClientRequestCtx, id: string, body: ReplyClientRequestBody): Promise<ClientRequestDetailView> {
  const side = sideOf(ctx);
  requireKey(ctx, 'tasks.view');
  requireKey(ctx, 'tasks.edit');
  const row = await loadVisible(ctx, id, true);
  // D7: internal notes are the firm's only; a client-side caller cannot post one.
  if (body.visibility === 'internal' && side !== 'practice') throw new AppError('CLIENT_REQUEST_SIDE_INVALID');
  if (row.status !== 'open') throw new AppError('CLIENT_REQUEST_STATE_INVALID', { status: row.status });

  await repo.insertMessage(ctx.client, {
    companyId: ctx.companyId,
    requestId: id,
    kind: 'message',
    event: null,
    visibility: body.visibility,
    body: body.body,
    authorId: ctx.actor.userId,
    authorSide: side,
    viaType: ctx.via.scopeType,
    viaId: ctx.via.scopeId,
  });
  if (body.visibility === 'internal') {
    // Never moves the turn, never changes what the client sees (so no version bump).
    await repo.patch(ctx.client, ctx.companyId, id, { internalActivity: true, bumpVersion: false });
  } else {
    await repo.patch(ctx.client, ctx.companyId, id, { sharedActivity: { side, countsAsMessage: true }, waitingOn: other(side), bumpVersion: true });
  }
  const fresh = (await repo.findById(ctx.client, ctx.companyId, id))!;
  await audit(ctx, AUDIT_ACTIONS.CLIENT_REQUEST_REPLIED, fresh, fresh.status, { visibility: body.visibility });
  if (body.visibility === 'shared') announce(ctx, 'replied', id, side);
  return detailOf(ctx, side, fresh);
}

type Transition = 'resolve' | 'cancel' | 'reopen';

async function transition(ctx: ClientRequestCtx, id: string, kind: Transition, body: TransitionClientRequestBody): Promise<ClientRequestDetailView> {
  const side = sideOf(ctx);
  requireKey(ctx, 'tasks.view');
  requireKey(ctx, 'tasks.edit');
  const row = await loadVisible(ctx, id, true);

  if (kind === 'resolve' && side === 'client' && row.kind !== 'question') {
    throw new AppError('CLIENT_REQUEST_KIND_NOT_ALLOWED', { kind: row.kind, side });
  }
  if (kind === 'cancel' && !isRaiser(ctx, side, row)) throw new AppError('CLIENT_REQUEST_NOT_RAISER');
  if (kind === 'reopen' && side !== 'practice') throw new AppError('CLIENT_REQUEST_SIDE_INVALID');

  const expected = kind === 'reopen' ? 'resolved' : 'open';
  if (row.status !== expected) throw new AppError('CLIENT_REQUEST_STATE_INVALID', { status: row.status });
  if (row.version !== body.expectedVersion) throw new AppError('CLIENT_REQUEST_VERSION_CONFLICT');

  const event = kind === 'resolve' ? 'resolved' : kind === 'cancel' ? 'cancelled' : 'reopened';
  await repo.insertMessage(ctx.client, {
    companyId: ctx.companyId,
    requestId: id,
    kind: 'event',
    event,
    visibility: 'shared',
    body: body.note ?? null,
    authorId: ctx.actor.userId,
    authorSide: side,
    viaType: ctx.via.scopeType,
    viaId: ctx.via.scopeId,
  });
  await repo.patch(ctx.client, ctx.companyId, id, {
    status: kind === 'resolve' ? 'resolved' : kind === 'cancel' ? 'cancelled' : 'open',
    ...(kind === 'resolve' ? { resolved: { by: ctx.actor.userId } } : {}),
    ...(kind === 'cancel' ? { cancelled: { by: ctx.actor.userId } } : {}),
    // D4: a reopened query or document request is the client's move again; a reopened question is the firm's.
    ...(kind === 'reopen' ? { resolved: 'clear' as const, waitingOn: row.kind === 'question' ? ('practice' as const) : ('client' as const) } : {}),
    sharedActivity: { side, countsAsMessage: false },
    bumpVersion: true,
  });
  const fresh = (await repo.findById(ctx.client, ctx.companyId, id))!;
  const action =
    kind === 'resolve' ? AUDIT_ACTIONS.CLIENT_REQUEST_RESOLVED : kind === 'cancel' ? AUDIT_ACTIONS.CLIENT_REQUEST_CANCELLED : AUDIT_ACTIONS.CLIENT_REQUEST_REOPENED;
  await audit(ctx, action, fresh, fresh.status);
  announce(ctx, event, id, side);
  return detailOf(ctx, side, fresh);
}

export const resolve = (ctx: ClientRequestCtx, id: string, body: TransitionClientRequestBody) => transition(ctx, id, 'resolve', body);
export const cancel = (ctx: ClientRequestCtx, id: string, body: TransitionClientRequestBody) => transition(ctx, id, 'cancel', body);
export const reopen = (ctx: ClientRequestCtx, id: string, body: TransitionClientRequestBody) => transition(ctx, id, 'reopen', body);

// ------------------------------------------------------------------ T-1804 home

/** D5: the same counts as `GET /client-requests/counts` plus the top open requests waiting on the caller's side. */
export async function homeSection(ctx: ClientRequestCtx): Promise<ClientHomeRequests> {
  const side = sideOf(ctx);
  requireKey(ctx, 'tasks.view');
  const visible = visibleLinkTypes(ctx);
  const rows = await repo.topWaiting(ctx.client, ctx.companyId, visible, side, CLIENT_HOME_TOP_REQUESTS_MAX);
  return { counts: await repo.counts(ctx.client, ctx.companyId, visible, side), top: await summariesOf(ctx, side, rows) };
}

/** D4: the other side's shared thread entries for the home feed (a message or a request event), never internal notes. */
export async function homeActivity(ctx: ClientRequestCtx, days: number, limit: number): Promise<ClientActivityItem[]> {
  const side = sideOf(ctx);
  if (!has(ctx, 'tasks.view')) return [];
  const rows = await repo.recentSharedEntries(ctx.client, ctx.companyId, visibleLinkTypes(ctx), other(side), days, limit);
  const actor = await shapeActors(ctx, rows.map((r) => ({ userId: r.authorId, viaType: r.viaType, viaId: r.viaId })));
  return rows.map((r) => ({
    at: r.at,
    source: 'request' as const,
    event: r.kind === 'message' ? ('message' as const) : r.event!,
    actor: actor({ userId: r.authorId, viaType: r.viaType, viaId: r.viaId }),
    target: { kind: 'request' as const, id: r.requestId, label: `REQ-${r.seq} ${r.title}`.slice(0, 200) },
  }));
}

// ------------------------------------------------------------------- alerts (T-2601)

/** The request row for the alert job (its own company session, no caller). */
export async function findRequestForAlert(client: PoolClient, companyId: string, id: string): Promise<ClientRequestRow | null> {
  return repo.findById(client, companyId, id);
}

/** Open requests whose due date lies in `from`..`to` (inclusive), for the daily due-date check. */
export async function listDueForAlert(client: PoolClient, companyId: string, from: string, to: string): Promise<ClientRequestRow[]> {
  return repo.listOpenDueBetween(client, companyId, from, to);
}

/** Whether a person with these permission keys may see the request (D6), for choosing alert recipients. */
export function mayBeAlerted(keys: ReadonlySet<string>, row: Pick<ClientRequestRow, 'linkType'>): boolean {
  return keys.has('tasks.edit') && keys.has('tasks.view') && canSeeLink({ permissions: keys as ReadonlySet<PermissionKey> }, row.linkType);
}
