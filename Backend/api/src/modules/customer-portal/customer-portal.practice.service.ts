import { emailToLoginId, loginIdToEmail, mobileOf, PORTAL_PASSWORD_DAYS, PORTAL_ROLE_SLUGS } from '@books/shared';
import type {
  BulkCustomerLoginBody,
  BulkCustomerLoginResponse,
  CreateCustomerLoginBody,
  CustomerLoginList,
  CustomerLoginSecret,
  CustomerLoginView,
  CustomerSizeBody,
  PracticeCustomerListQuery,
  PracticeCustomerListResponse,
  PracticeUploadListQuery,
  PracticeUploadListResponse,
} from '@books/shared';
import { randomInt } from 'node:crypto';
import type { PoolClient } from 'pg';

import * as repo from './customer-portal.practice.repository.js';
import * as uploadsRepo from './customer-portal.uploads.repository.js';
import { plainView } from './customer-portal.uploads.service.js';
import { afterCommitMark, afterCommitRollbackTo } from '../../common/after-commit.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { recordOnAcrossScopes } from '../audit/audit.service.js';
import * as authService from '../auth/auth.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import { assertCanAddUser } from '../subscriptions/subscriptions.entitlements.js';
import * as tenancyService from '../tenancy/tenancy.service.js';
import * as membersService from '../users/users.members.service.js';

/**
 * The accountant's side: every customer with what they sent, all papers in one inbox, and the logins the firm gives its
 * customers. A login is an ordinary account with one role at the company. The firm only ever changes accounts it made
 * itself and that are used nowhere else.
 */
export interface FirmCtx {
  client: PoolClient;
  tenancy: TenancyContext;
  scope: uploadsRepo.FirmScope;
  actor: { userId: string; ip?: string; requestId?: string };
  permissions: ReadonlySet<string>;
}

export async function buildCtx(input: { client: PoolClient; userId: string; tenancy: TenancyContext; ip: string; requestId: string }): Promise<FirmCtx> {
  const { client, userId, tenancy } = input;
  if (tenancy.scopeType !== 'ca_firm' || !tenancy.scopeId || tenancy.caFirmId !== tenancy.scopeId) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const wide = await tenancyService.hasFirmWideReach(client, userId, tenancy.scopeId);
  return {
    client,
    tenancy,
    scope: { firmId: tenancy.scopeId, userId, staffOnly: !wide },
    actor: { userId, ip: input.ip, requestId: input.requestId },
    permissions: new Set(await rbacService.getEffectivePermissions(userId, 'ca_firm', tenancy.scopeId)),
  };
}

export async function assertReach(ctx: FirmCtx, companyIds: string[]): Promise<void> {
  const ids = [...new Set(companyIds)];
  if ((await repo.reachable(ctx.client, ctx.scope, ids)).size !== ids.length) throw new AppError('PORTAL_CUSTOMER_NOT_FOUND');
}

/** Every customer this person can work on. */
export const reachableCompanies = (ctx: FirmCtx): Promise<string[]> => repo.listReach(ctx.client, ctx.scope);

// ----------------------------------------------------------------- customers and papers

export async function customers(ctx: FirmCtx, q: PracticeCustomerListQuery): Promise<PracticeCustomerListResponse> {
  const { rows, total, totals } = await repo.listCustomers(ctx.client, ctx.scope, q);
  return { ...tenancyService.toPaginated(rows, total, q.page, q.pageSize), totals };
}

export async function setSize(ctx: FirmCtx, body: CustomerSizeBody): Promise<{ updated: number }> {
  await assertReach(ctx, body.companyIds);
  return { updated: await repo.setSize(ctx.client, ctx.scope.firmId, [...new Set(body.companyIds)], body.size) };
}

export async function uploads(ctx: FirmCtx, q: PracticeUploadListQuery): Promise<PracticeUploadListResponse> {
  const { rows, total, counts } = await uploadsRepo.list(ctx.client, { firm: ctx.scope }, q);
  const data = rows.map((r) => ({
    ...plainView(r),
    uploadedBy: { kind: 'person' as const, id: r.uploadedBy, name: r.uploaderName },
    company: { id: r.companyId, name: r.companyName },
  }));
  return { ...tenancyService.toPaginated(data, total, q.page, q.pageSize), counts };
}

// -------------------------------------------------------------------- logins

/** No 0/o, 1/l/i: people read these out over the phone. About 59 bits, and it works for two weeks at most. */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export function startingPassword(): string {
  const group = (): string => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `${group()}-${group()}-${group()}`;
}
const expiry = (): Date => new Date(Date.now() + PORTAL_PASSWORD_DAYS * 24 * 60 * 60 * 1000);

const canGiveFull = (ctx: FirmCtx): boolean => ctx.permissions.has('portal.share') && ctx.permissions.has('users.create');

interface Facts {
  hasAccess: boolean;
  /** Everything this account opens is a simple portal login from this firm, at a customer the firm still looks after. */
  onlyOurs: boolean;
}

async function factsOf(ctx: FirmCtx, l: repo.LoginRow): Promise<Facts> {
  const assignments = await rbacService.listAssignmentsOf(ctx.client, l.userId);
  const given = await repo.companiesGiven(ctx.client, ctx.scope.firmId, l.userId);
  return {
    hasAccess: assignments.some((a) => a.scopeType === 'company' && a.scopeId === l.companyId),
    onlyOurs: assignments.every(
      (a) => a.scopeType === 'company' && a.scopeId !== null && given.has(a.scopeId) && a.slug === PORTAL_ROLE_SLUGS[given.get(a.scopeId)!],
    ),
  };
}

/** An owner runs their own company once they have signed in; until then the firm can still send a new password. */
const isTheirOwn = (l: repo.LoginRow): boolean => l.access === 'full' && l.passwordExpiresAt === null;

async function viewOf(ctx: FirmCtx, l: repo.LoginRow): Promise<CustomerLoginView> {
  const { hasAccess, onlyOurs } = await factsOf(ctx, l);
  const may = ctx.permissions.has('portal.share');
  const state = !hasAccess ? 'off' : l.passwordExpiresAt === null ? 'active' : l.passwordExpiresAt.getTime() <= Date.now() ? 'expired' : 'waiting';
  return {
    id: l.id,
    fullName: l.fullName,
    loginId: emailToLoginId(l.email),
    access: l.access,
    state,
    lastSignInAt: l.lastLoginAt?.toISOString() ?? null,
    createdAt: l.createdAt.toISOString(),
    canReset: may && hasAccess && onlyOurs && !isTheirOwn(l),
    canTurnOff: may && l.access === 'simple',
  };
}

export async function logins(ctx: FirmCtx, companyId: string): Promise<CustomerLoginList> {
  await assertReach(ctx, [companyId]);
  const views: CustomerLoginView[] = [];
  for (const l of await repo.listLogins(ctx.client, ctx.scope.firmId, companyId)) views.push(await viewOf(ctx, l));
  return { logins: views, canManage: ctx.permissions.has('portal.share'), canGiveFullAccess: canGiveFull(ctx) };
}

async function audit(ctx: FirmCtx, action: string, companyId: string, loginRowId: string, summary: Record<string, unknown>): Promise<void> {
  // Never the password.
  await recordOnAcrossScopes(ctx.client, { action, scopeType: 'company', scopeId: companyId, companyId, entityType: 'portal_login', entityId: loginRowId, summary }, ctx.actor);
}

async function changeAccess(ctx: FirmCtx, companyId: string, userId: string, access: 'simple' | 'full', give: boolean): Promise<void> {
  if (give) await assertCanAddUser(ctx.client, { kind: 'company', id: companyId });
  const { roleId } = await rbacService.changeFirmGivenRole(ctx.client, { firmId: ctx.scope.firmId, companyId, userId, roleSlug: PORTAL_ROLE_SLUGS[access], give }, ctx.actor);
  // The company's own list of people follows, in the company's session.
  const partnerId = await tenancyService.getCompanyPartnerId(ctx.client, companyId);
  await tenancyService.withTemporaryScope(ctx.client, ctx.actor.userId, ctx.tenancy, { scopeType: 'company', companyId, partnerId }, () =>
    membersService.recordFirmGivenMember(ctx.client, companyId, userId, give, ctx.actor.userId, roleId),
  );
}

export async function createLogin(ctx: FirmCtx, companyId: string, body: CreateCustomerLoginBody): Promise<CustomerLoginSecret> {
  await assertReach(ctx, [companyId]);
  if (body.access === 'full' && !canGiveFull(ctx)) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'users.create' });

  const email = loginIdToEmail(body.loginId);
  const mobile = mobileOf(emailToLoginId(email));
  let password: string | null = startingPassword();
  let userId = await authService.createSharedAccount(ctx.client, { email, fullName: body.fullName, phone: mobile ? `+91${mobile}` : null, password, expiresAt: expiry() });
  if (userId === null) {
    // One person can run several of the firm's customers with one login. Anyone else's account is never touched.
    const account = await authService.findAccountByEmail(ctx.client, email);
    const given = account ? await repo.companiesGiven(ctx.client, ctx.scope.firmId, account.id) : new Map<string, never>();
    if (!account || given.size === 0) throw new AppError('PORTAL_LOGIN_TAKEN');
    if (given.has(companyId)) throw new AppError('PORTAL_LOGIN_EXISTS');
    userId = account.id;
    password = null;
  }

  await changeAccess(ctx, companyId, userId, body.access, true);
  const id = await repo.insertLogin(ctx.client, { companyId, userId, firmId: ctx.scope.firmId, access: body.access, createdBy: ctx.actor.userId, newPassword: password !== null });
  await audit(ctx, AUDIT_ACTIONS.PORTAL_LOGIN_CREATED, companyId, id, { userId, access: body.access, newAccount: password !== null });
  return { login: await viewOf(ctx, (await repo.lockLogin(ctx.client, ctx.scope.firmId, id))!), password };
}

/** Row by row: one bad row is reported and the rest are kept. */
export async function createLogins(ctx: FirmCtx, body: BulkCustomerLoginBody): Promise<BulkCustomerLoginResponse> {
  const results: BulkCustomerLoginResponse['results'] = [];
  for (const row of body.logins) {
    const mark = afterCommitMark(ctx.client);
    await ctx.client.query('SAVEPOINT portal_login');
    try {
      const { password } = await createLogin(ctx, row.companyId, { fullName: row.fullName, loginId: row.loginId, access: 'simple' });
      await ctx.client.query('RELEASE SAVEPOINT portal_login');
      results.push({ companyId: row.companyId, loginId: emailToLoginId(row.loginId), password, failed: null });
    } catch (error) {
      await ctx.client.query('ROLLBACK TO SAVEPOINT portal_login');
      afterCommitRollbackTo(ctx.client, mark);
      if (!(error instanceof AppError)) throw error;
      results.push({ companyId: row.companyId, loginId: emailToLoginId(row.loginId), password: null, failed: error.reason });
    }
  }
  return { results };
}

async function lockedLogin(ctx: FirmCtx, id: string): Promise<repo.LoginRow> {
  const login = await repo.lockLogin(ctx.client, ctx.scope.firmId, id);
  if (!login || (await repo.reachable(ctx.client, ctx.scope, [login.companyId])).size === 0) throw new AppError('PORTAL_LOGIN_NOT_FOUND');
  return login;
}

export async function resetPassword(ctx: FirmCtx, id: string): Promise<CustomerLoginSecret> {
  const login = await lockedLogin(ctx, id);
  if (!(await viewOf(ctx, login)).canReset) throw new AppError('PORTAL_LOGIN_NOT_YOURS');
  const password = startingPassword();
  await authService.resetToStartingPassword(ctx.client, login.userId, password, expiry());
  await repo.touchPassword(ctx.client, id);
  await audit(ctx, AUDIT_ACTIONS.PORTAL_LOGIN_RESET, login.companyId, id, { userId: login.userId });
  return { login: await viewOf(ctx, await lockedLogin(ctx, id)), password };
}

export async function turn(ctx: FirmCtx, id: string, on: boolean): Promise<CustomerLoginView> {
  const login = await lockedLogin(ctx, id);
  if (login.access !== 'simple') throw new AppError('PORTAL_LOGIN_NOT_YOURS');
  const { state } = await viewOf(ctx, login);
  if ((state !== 'off') !== on) {
    await changeAccess(ctx, login.companyId, login.userId, login.access, on);
    await audit(ctx, on ? AUDIT_ACTIONS.PORTAL_LOGIN_TURNED_ON : AUDIT_ACTIONS.PORTAL_LOGIN_TURNED_OFF, login.companyId, id, { userId: login.userId });
  }
  return viewOf(ctx, await lockedLogin(ctx, id));
}
