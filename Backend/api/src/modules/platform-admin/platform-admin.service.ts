import { USAGE_AREAS } from '@books/shared';
import type {
  AdminAttentionKind, AdminBusinessList, AdminBusinessQuery, AdminFirm, AdminFirmDetail, AdminFirmList, AdminFirmQuery, AdminHome, AdminUsageQuery, AdminUsageView, AdminUser, AdminUserAction,
  AdminUserList, AdminUserQuery,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

import * as repo from './platform-admin.repository.js';
import { usageHints } from './usage.hints.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { escapeLike } from '../../lib/sql.js';
import { recordOn } from '../audit/audit.service.js';
import * as authService from '../auth/auth.service.js';
import { toPaginated } from '../tenancy/tenancy.service.js';

/**
 * M46: the platform's own people looking after their customers: accounting firms, businesses, everyone's sign-in, money
 * and use. Who and how much, never what is in the books.
 */
export interface AdminCtx {
  client: PoolClient;
  permissions: ReadonlySet<string>;
  actor: { userId: string; ip: string; requestId: string };
}

const USAGE_DAYS_ON_FIRM = 30;
const PLACES_SHOWN = 20;
const INCOME_MONTHS = 12;
const BUSIEST_FIRMS = 5;

const likeOf = (search: string | undefined): string | null => (search ? `%${escapeLike(search)}%` : null);
const offsetOf = (q: { page: number; pageSize: number }): number => (q.page - 1) * q.pageSize;

function sortOf<T extends string>(sort: string | undefined, allowed: readonly T[], fallback: T): { sort: T; dir: 'asc' | 'desc' } {
  const [field, dir] = (sort ?? '').split(':');
  const known = allowed.find((name) => name === field);
  return known ? { sort: known, dir: dir === 'desc' ? 'desc' : 'asc' } : { sort: fallback, dir: 'asc' };
}

function visibleTo(ctx: AdminCtx) {
  return { plans: ctx.permissions.has('plans.view'), people: ctx.permissions.has('users.view'), activity: ctx.permissions.has('audit.view') };
}

const planOf = (row: { subscription_id: string | null; plan_name: string | null; state: repo.FirmRow['state'] }, show: boolean): AdminFirm['plan'] =>
  show && row.subscription_id && row.plan_name && row.state ? { subscriptionId: row.subscription_id, planName: row.plan_name, state: row.state } : null;

function toFirm(row: repo.FirmRow, see: ReturnType<typeof visibleTo>): AdminFirm {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    partner: row.partner_id && row.partner_name && row.partner_status ? { id: row.partner_id, name: row.partner_name, status: row.partner_status } : null,
    owner: see.people && row.owner_name && row.owner_email ? { fullName: row.owner_name, email: row.owner_email } : null,
    clientCount: row.client_count,
    teamCount: row.team_count,
    plan: planOf(row, see.plans),
    lastActiveOn: see.activity ? row.last_active : null,
    health: see.activity || row.health === 'suspended' ? row.health : null,
    createdAt: row.created_at.toISOString(),
  };
}

export async function listFirms(ctx: AdminCtx, query: AdminFirmQuery): Promise<AdminFirmList> {
  const see = visibleTo(ctx);
  // Filtering or sorting by activity would tell what the column hides.
  if (!see.activity && query.health && query.health !== 'suspended') throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'audit.view' });
  const sorts = see.activity ? (['name', 'clients', 'team', 'lastActive', 'createdAt'] as const) : (['name', 'clients', 'team', 'createdAt'] as const);
  const { rows, total } = await repo.listFirms(ctx.client, {
    search: likeOf(query.search),
    searchPeople: see.people,
    health: query.health ?? null,
    ...sortOf<repo.FirmSort>(query.sort, sorts, 'name'),
    limit: query.pageSize,
    offset: offsetOf(query),
  });
  return { ...toPaginated(rows.map((row) => toFirm(row, see)), total, query.page, query.pageSize), visible: see };
}

export async function getFirm(ctx: AdminCtx, firmId: string): Promise<AdminFirmDetail> {
  const row = await repo.findFirm(ctx.client, firmId);
  if (!row) throw new AppError('TENANCY_CA_FIRM_NOT_FOUND');
  const see = visibleTo(ctx);
  return {
    ...toFirm(row, see),
    registrationNumber: row.registration_number,
    visible: see,
    usage: see.activity ? (await repo.firmUsage(ctx.client, firmId, USAGE_DAYS_ON_FIRM)).filter((u) => USAGE_AREAS.includes(u.area)) : null,
    pendingInvitations: await repo.pendingFirmInvitations(ctx.client, firmId),
    canChangeStatus: ctx.permissions.has('company.edit'),
  };
}

export async function listBusinesses(ctx: AdminCtx, query: AdminBusinessQuery): Promise<AdminBusinessList> {
  const plans = visibleTo(ctx).plans;
  const { rows, total } = await repo.listBusinesses(ctx.client, {
    search: likeOf(query.search),
    firmId: query.firmId && query.firmId !== 'none' ? query.firmId : null,
    withoutFirm: query.firmId === 'none',
    status: query.status ?? null,
    ...sortOf(query.sort, ['name', 'createdAt'] as const, 'name'),
    limit: query.pageSize,
    offset: offsetOf(query),
  });
  const data = rows.map((row) => ({
    id: row.id,
    name: row.name,
    status: row.status,
    city: row.city,
    firm: row.firm_id && row.firm_name ? { id: row.firm_id, name: row.firm_name } : null,
    userCount: row.user_count,
    plan: planOf(row, plans),
    createdAt: row.created_at.toISOString(),
  }));
  return { ...toPaginated(data, total, query.page, query.pageSize), visible: { plans } };
}

// ---------------------------------------------------------------------- users

const mayManage = (ctx: AdminCtx, row: repo.UserRow): boolean => ctx.permissions.has('users.edit') && row.kind !== 'platform' && row.id !== ctx.actor.userId;

async function toUsers(ctx: AdminCtx, rows: repo.UserRow[]): Promise<AdminUser[]> {
  const places = rows.length === 0 ? [] : await repo.placesOf(ctx.client, rows.map((r) => r.id), PLACES_SHOWN);
  return rows.map((row) => {
    const own = places.filter((p) => p.user_id === row.id);
    return {
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      phone: row.phone,
      kind: row.kind,
      state: row.state,
      mfaEnabled: row.mfa_enabled,
      lastLoginAt: row.last_login_at?.toISOString() ?? null,
      createdAt: row.created_at.toISOString(),
      places: own.map((p) => ({ scopeType: p.scope_type, scopeId: p.scope_id, name: p.name, roles: p.roles })),
      placeCount: own[0]?.place_count ?? 0,
      canManage: mayManage(ctx, row),
    };
  });
}

export async function listUsers(ctx: AdminCtx, query: AdminUserQuery): Promise<AdminUserList> {
  const { rows, total } = await repo.listUsers(ctx.client, {
    search: likeOf(query.search),
    kind: query.kind ?? null,
    state: query.state ?? null,
    firmId: query.firmId ?? null,
    ...sortOf(query.sort, ['name', 'lastLogin', 'createdAt'] as const, 'name'),
    limit: query.pageSize,
    offset: offsetOf(query),
  });
  return toPaginated(await toUsers(ctx, rows), total, query.page, query.pageSize);
}

async function readUser(ctx: AdminCtx, userId: string): Promise<repo.UserRow> {
  const row = await repo.findUser(ctx.client, userId);
  if (!row) throw new AppError('AUTH_USER_NOT_FOUND');
  return row;
}

const ACTION_AUDIT: Record<AdminUserAction, string> = {
  suspend: AUDIT_ACTIONS.SIGN_IN_STOPPED,
  restore: AUDIT_ACTIONS.SIGN_IN_ALLOWED,
  unlock: AUDIT_ACTIONS.ACCOUNT_UNLOCKED,
  'sign-out': AUDIT_ACTIONS.SIGNED_OUT_BY_PLATFORM,
};

/** Repeating an action that already happened changes nothing and is not logged again. */
export async function actOnUser(ctx: AdminCtx, userId: string, action: AdminUserAction, meta: { userAgent: string | null; ipAddress: string | null; requestId: string }): Promise<AdminUser> {
  const { client, actor } = ctx;
  const row = await readUser(ctx, userId);
  if (row.id === actor.userId) throw new AppError('USERS_CANNOT_DEACTIVATE_SELF');
  // The platform's own team has its own page, with its own rules about who may remove whom.
  if (row.kind === 'platform') throw new AppError('USERS_PLATFORM_STAFF_ELSEWHERE');

  let changed = true;
  if (action === 'suspend') changed = await authService.setSignInAllowed(client, userId, false, meta, actor.userId);
  else if (action === 'restore') changed = await authService.setSignInAllowed(client, userId, true, meta, actor.userId);
  else if (action === 'unlock') changed = await authService.unlockAccount(client, userId);
  else authService.signOutEverywhere(client, userId, meta, actor.userId);

  if (changed) await recordOn(client, { action: ACTION_AUDIT[action], scopeType: 'platform', scopeId: null, entityType: 'user', entityId: userId }, actor);
  const [user] = await toUsers(ctx, [await readUser(ctx, userId)]);
  return user!;
}

// ----------------------------------------------------------------------- home

/** Which permission shows each line. Order = the order on the page. */
const ATTENTION: readonly (readonly [AdminAttentionKind, string])[] = [
  ['bills_overdue', 'plans.view'],
  ['trials_ending', 'plans.view'],
  ['trials_ended', 'plans.view'],
  ['website_requests', 'tasks.view'],
  ['support_waiting', 'tasks.view'],
  ['firms_not_started', 'audit.view'],
  ['firms_quiet', 'audit.view'],
  ['invitations_expired', 'users.view'],
  ['users_locked', 'users.view'],
];

export async function getHome(ctx: AdminCtx): Promise<AdminHome> {
  const attention: AdminHome['attention'] = [];
  for (const [kind, permission] of ATTENTION) {
    if (!ctx.permissions.has(permission)) continue;
    const count = await repo.attentionCount(ctx.client, kind);
    if (count > 0) attention.push({ kind, count });
  }
  const see = visibleTo(ctx);
  const busiestFirms = see.activity ? await repo.busiestFirms(ctx.client, USAGE_DAYS_ON_FIRM, BUSIEST_FIRMS) : null;
  if (!see.plans) return { attention, money: null, busiestFirms };
  const plans = await repo.revenueByPlan(ctx.client);
  const totals = await repo.moneyTotals(ctx.client);
  return {
    attention,
    busiestFirms,
    money: {
      currency: 'INR',
      monthlyRevenue: plans.reduce((sum, p) => sum.plus(p.monthly), new Decimal(0)).toFixed(2),
      payingCustomers: plans.reduce((sum, p) => sum + p.customers, 0),
      trials: totals.trials,
      overdueAmount: totals.overdue_amount,
      overdueBills: totals.overdue_bills,
      collectedThisMonth: totals.collected,
      receivedByMonth: await repo.receivedByMonth(ctx.client, INCOME_MONTHS),
      byPlan: plans.map((p) => ({ planId: p.plan_id, planName: p.plan_name, customers: p.customers, monthlyRevenue: p.monthly })),
    },
  };
}

// ---------------------------------------------------------------------- usage

export async function getUsage(ctx: AdminCtx, query: AdminUsageQuery): Promise<AdminUsageView> {
  const days = Number(query.days);
  const audience = query.audience === 'all' ? null : query.audience;
  const rows = new Map((await repo.usageByArea(ctx.client, days, audience)).map((row) => [row.area, row]));
  const totals = await repo.usageTotals(ctx.client, days, audience);
  const areas = USAGE_AREAS.map((area) => {
    const row = rows.get(area);
    return {
      area,
      people: row?.people ?? 0,
      previousPeople: row?.previous_people ?? 0,
      firms: row?.firms ?? 0,
      changes: row?.changes ?? 0,
      corrections: row?.corrections ?? 0,
      planBlocks: row?.plan_blocks ?? 0,
      failures: row?.failures ?? 0,
      slow: row?.slow ?? 0,
    };
  }).sort((a, b) => b.people - a.people || b.changes - a.changes);
  return {
    days,
    audience: query.audience,
    activePeople: totals.people,
    previousActivePeople: totals.previous_people,
    activeFirms: totals.firms,
    totalFirms: totals.total_firms,
    changes: totals.changes,
    previousChanges: totals.previous_changes,
    trend: await repo.usageTrend(ctx.client, days, days > 30 ? 7 : 1, audience),
    areas,
    hints: usageHints(areas),
    since: totals.since,
  };
}
