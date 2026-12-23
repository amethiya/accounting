import type { CompanySupportAccessList, RequestSupportAccessBody, SupportAccess, SupportAccessList, SupportAccessQuery } from '@books/shared';
import type { PoolClient } from 'pg';

import * as repo from './support-access.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as authService from '../auth/auth.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * M46, Q-ROLE-11 A: platform support reads a company's books only with that company's consent.
 *
 *   one named colleague asks, with a reason  ->  the company approves  ->  read-only for 24 hours, every request audited
 *
 * This module only keeps the record and answers "is a window open?". The tenancy plugin asks that on every request a
 * platform user makes inside a company, and rbac turns it into read keys (`getRequestPermissions`).
 */
export interface SupportCtx {
  client: PoolClient;
  tenancy: TenancyContext;
  actor: Actor;
}
interface Actor {
  userId: string;
  ip: string;
  requestId: string;
}

export async function findOpenWindow(client: PoolClient, userId: string, companyId: string): Promise<{ id: string; expiresAt: string } | null> {
  const open = await repo.findOpenWindow(client, userId, companyId);
  return open ? { id: open.id, expiresAt: open.expiresAt.toISOString() } : null;
}

/** One audit row per request read under a window. The path only: a query string may hold a searched name. */
export async function recordSupportView(client: PoolClient, accessId: string, companyId: string, url: string, actor: Actor): Promise<void> {
  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.SUPPORT_ACCESS_VIEWED,
      scopeType: 'company',
      scopeId: companyId,
      companyId,
      entityType: 'support_access',
      entityId: accessId,
      summary: { path: url.split('?')[0] },
    },
    actor,
  );
}

async function toViews(ctx: SupportCtx, rows: repo.SupportAccessRow[]): Promise<SupportAccess[]> {
  if (rows.length === 0) return [];
  const userIds = rows.flatMap((row) => [row.requestedBy, row.decidedBy, row.endedBy].filter((id): id is string => id !== null));
  const names = new Map((await authService.getUserBasics(userIds)).map((user) => [user.id, user.fullName]));
  const companies = await tenancyService.getCompanyNames(ctx.client, [...new Set(rows.map((row) => row.companyId))]);
  const person = (id: string) => ({ userId: id, fullName: names.get(id) ?? '' });
  return rows.map((row) => ({
    id: row.id,
    company: { id: row.companyId, name: companies.get(row.companyId) ?? '' },
    requestedBy: person(row.requestedBy),
    reason: row.reason,
    state: row.state,
    requestedAt: row.requestedAt.toISOString(),
    decidedBy: row.decidedBy ? person(row.decidedBy) : null,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    endedBy: row.endedBy ? person(row.endedBy) : null,
    endedAt: row.endedAt?.toISOString() ?? null,
    isMine: row.requestedBy === ctx.actor.userId,
  }));
}

async function finishWith(ctx: SupportCtx, row: repo.SupportAccessRow, action: string): Promise<SupportAccess> {
  await recordOn(
    ctx.client,
    {
      action,
      scopeType: 'company',
      scopeId: row.companyId,
      companyId: row.companyId,
      entityType: 'support_access',
      entityId: row.id,
      summary: { requestedBy: row.requestedBy, ...(row.expiresAt ? { expiresAt: row.expiresAt.toISOString() } : {}) },
    },
    ctx.actor,
  );
  const [view] = await toViews(ctx, [row]);
  return view as SupportAccess;
}

function toPage(query: SupportAccessQuery, data: SupportAccess[], total: number): SupportAccessList {
  return tenancyService.toPaginated(data, total, query.page, query.pageSize);
}

// -------------------------------------------------------- the platform's side

export async function listForPlatform(ctx: SupportCtx, query: SupportAccessQuery): Promise<SupportAccessList> {
  if (ctx.tenancy.scopeType !== 'platform') return toPage(query, [], 0);
  const { rows, total } = await repo.list(ctx.client, { companyId: null, openOnly: query.show === 'open', page: query.page, pageSize: query.pageSize });
  return toPage(query, await toViews(ctx, rows), total);
}

export async function requestAccess(ctx: SupportCtx, body: RequestSupportAccessBody): Promise<SupportAccess> {
  if (ctx.tenancy.scopeType !== 'platform') throw new AppError('SUPPORT_ACCESS_PLATFORM_ONLY');
  const known = await tenancyService.getCompanyNames(ctx.client, [body.companyId]);
  if (!known.has(body.companyId)) throw new AppError('TENANCY_COMPANY_FORBIDDEN');
  if (await repo.findOpenWindow(ctx.client, ctx.actor.userId, body.companyId)) throw new AppError('SUPPORT_ACCESS_ALREADY_OPEN');
  await repo.withdrawStale(ctx.client, ctx.actor.userId, body.companyId);
  const row = await repo.insert(ctx.client, { companyId: body.companyId, requestedBy: ctx.actor.userId, reason: body.reason });
  if (!row) throw new AppError('SUPPORT_ACCESS_ALREADY_ASKED');
  return finishWith(ctx, row, AUDIT_ACTIONS.SUPPORT_ACCESS_REQUESTED);
}

/** The person who asked is done: a waiting request is withdrawn, an open window ends. */
export async function finishOwn(ctx: SupportCtx, accessId: string): Promise<SupportAccess> {
  if (ctx.tenancy.scopeType !== 'platform') throw new AppError('SUPPORT_ACCESS_NOT_FOUND');
  const row = await repo.lock(ctx.client, accessId, null);
  if (!row) throw new AppError('SUPPORT_ACCESS_NOT_FOUND');
  if (row.requestedBy !== ctx.actor.userId) throw new AppError('SUPPORT_ACCESS_NOT_YOURS');
  if (row.state === 'requested') {
    return finishWith(ctx, await repo.finish(ctx.client, row.id, 'withdrawn', ctx.actor.userId), AUDIT_ACTIONS.SUPPORT_ACCESS_WITHDRAWN);
  }
  if (row.state !== 'active') throw new AppError('SUPPORT_ACCESS_NOT_OPEN');
  return finishWith(ctx, await repo.finish(ctx.client, row.id, 'ended', ctx.actor.userId), AUDIT_ACTIONS.SUPPORT_ACCESS_ENDED);
}

// --------------------------------------------------------- the company's side

function requireCompany(ctx: SupportCtx, companyId: string): void {
  if (ctx.tenancy.companyId !== companyId) throw new AppError('TENANCY_PATH_COMPANY_MISMATCH');
}

/**
 * Who answers for the company: its own people. Its accounting firm may answer only when nobody at the company can manage
 * access. Never the platform or a partner, whatever permissions they hold.
 */
async function isCompanySide(ctx: SupportCtx, companyId: string): Promise<boolean> {
  const via = ctx.tenancy.via?.scopeType;
  if (via === 'company') return true;
  if (via !== 'ca_firm') return false;
  return !(await rbacService.hasAdministratorAt(ctx.client, { scopeType: 'company', scopeId: companyId }));
}

export async function listForCompany(ctx: SupportCtx, companyId: string, query: SupportAccessQuery): Promise<CompanySupportAccessList> {
  requireCompany(ctx, companyId);
  const { rows, total } = await repo.list(ctx.client, { companyId, openOnly: query.show === 'open', page: query.page, pageSize: query.pageSize });
  const mayEdit = (await rbacService.getRequestPermissions(ctx.actor.userId, ctx.tenancy)).includes('users.edit');
  return { ...toPage(query, await toViews(ctx, rows), total), canDecide: mayEdit && (await isCompanySide(ctx, companyId)) };
}

async function lockForCompany(ctx: SupportCtx, companyId: string, accessId: string): Promise<repo.SupportAccessRow> {
  requireCompany(ctx, companyId);
  if (!(await isCompanySide(ctx, companyId))) throw new AppError('SUPPORT_ACCESS_CLIENT_ONLY');
  const row = await repo.lock(ctx.client, accessId, companyId);
  if (!row) throw new AppError('SUPPORT_ACCESS_NOT_FOUND');
  // Someone who works both for the platform and at this company still needs a colleague's yes.
  if (row.requestedBy === ctx.actor.userId) throw new AppError('SUPPORT_ACCESS_CLIENT_ONLY');
  return row;
}

export async function decide(ctx: SupportCtx, companyId: string, accessId: string, decision: 'approved' | 'declined'): Promise<SupportAccess> {
  const row = await lockForCompany(ctx, companyId, accessId);
  if (row.state !== 'requested') throw new AppError('SUPPORT_ACCESS_NOT_WAITING');
  const decided = await repo.decide(ctx.client, row.id, decision, ctx.actor.userId);
  return finishWith(ctx, decided, decision === 'approved' ? AUDIT_ACTIONS.SUPPORT_ACCESS_APPROVED : AUDIT_ACTIONS.SUPPORT_ACCESS_DECLINED);
}

/** The company takes its permission back. The next request support makes is refused. */
export async function endForCompany(ctx: SupportCtx, companyId: string, accessId: string): Promise<SupportAccess> {
  const row = await lockForCompany(ctx, companyId, accessId);
  if (row.state !== 'active') throw new AppError('SUPPORT_ACCESS_NOT_OPEN');
  return finishWith(ctx, await repo.finish(ctx.client, row.id, 'ended', ctx.actor.userId), AUDIT_ACTIONS.SUPPORT_ACCESS_ENDED);
}
