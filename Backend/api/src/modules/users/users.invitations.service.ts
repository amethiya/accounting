import type { CreateInvitationBody, FieldIssue, Invitation, InvitationListQuery, Paginated } from '@books/shared';
import type { PoolClient } from 'pg';

import { renderInvitationEmail } from './users.invitations.mail.js';
import * as repo from './users.invitations.repository.js';
import { auditEvent, rejectRoles, roleProblem, rolesNotOffered, type Actor, type MemberScope } from './users.members.service.js';
import { afterCommit } from '../../common/after-commit.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { env } from '../../config/env.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import { mailQueue } from '../../jobs/queues.js';
import { generateInvitationToken, hashToken } from '../../lib/tokens.js';
import { recordOn } from '../audit/audit.service.js';
import * as authService from '../auth/auth.service.js';
import * as brandingService from '../branding/branding.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import { assertCanAddUser } from '../subscriptions/subscriptions.entitlements.js';
import { describeScope } from '../tenancy/tenancy.service.js';
import { parseSort, toPaginated } from '../tenancy/tenancy.service.js';

/**
 * Invitations (T-0703): invite, list, resend, revoke. The public half (lookup,
 * accept) is in users.invitations.public.ts.
 *
 * Grant rules are T-0701's, reached through rbac's `assertCanManageRoleAt` with
 * the managing key `users.create`: an inviter can invite only to roles they
 * could assign directly. The same rule is re-evaluated at acceptance.
 *
 * Secrets: the token exists in this process only long enough to be rendered
 * into the mail job (Redis, removed when the job finishes). The database keeps
 * its SHA-256; neither the token nor the hash goes into a response, a log line
 * or an audit summary.
 */

const INVITE_KEY: PermissionKey = 'users.create';
const REVOKE_KEY: PermissionKey = 'users.edit';
const MAX_SENDS = 10;
const SORT: Record<string, string> = { createdAt: 'created_at', email: 'email', expiresAt: 'expires_at' };

/** What the invited person is joining. The platform has no tenant row: its name is the default brand's, and it is always open. */
export async function describeInvitedScope(client: PoolClient, kind: MemberScope['kind'], id: string): Promise<{ name: string; active: boolean } | null> {
  if (kind === 'platform') return { name: (await brandingService.getScopeBrand(client, 'platform', null)).name, active: true };
  return describeScope(client, { scopeType: kind, scopeId: id });
}

// ----------------------------------------------------------------- views

async function toViews(client: PoolClient, scope: MemberScope, rows: repo.InvitationRow[]): Promise<Invitation[]> {
  if (rows.length === 0) return [];
  const summary = await describeInvitedScope(client, scope.kind, scope.id);
  const roles = new Map((await rbacService.getRolesByIds(client, [...new Set(rows.flatMap((row) => row.roleIds))])).map((role) => [role.id, role]));
  const people = new Map((await authService.getUserBasics(rows.map((row) => row.invitedBy))).map((person) => [person.id, person]));
  return rows.map((row) => ({
    id: row.id,
    scopeType: row.scopeType,
    scopeId: row.scopeType === 'platform' ? null : row.scopeId,
    scopeName: summary?.name ?? '',
    email: row.email,
    fullName: row.fullName,
    phone: row.phone,
    roles: row.roleIds.flatMap((id) => {
      const role = roles.get(id);
      return role ? [{ roleId: role.id, slug: role.slug, name: role.name }] : [];
    }),
    locale: row.locale === 'en' || row.locale === 'hi' ? row.locale : null,
    status: row.status === 'pending' && row.isExpired ? 'expired' : row.status,
    expiresAt: row.expiresAt.toISOString(),
    sendCount: row.sendCount,
    lastSentAt: row.lastSentAt.toISOString(),
    invitedBy: { userId: row.invitedBy, fullName: people.get(row.invitedBy)?.fullName ?? '' },
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
  }));
}

async function oneView(client: PoolClient, scope: MemberScope, row: repo.InvitationRow): Promise<Invitation> {
  const [view] = await toViews(client, scope, [row]);
  if (!view) throw new AppError('USERS_INVITATION_NOT_FOUND');
  return view;
}

function emailDomain(email: string): string {
  return email.split('@')[1]?.toLowerCase() ?? '';
}

// ------------------------------------------------------------- mail job

/**
 * Renders the message and queues it AFTER the request transaction commits
 * (T-0708 `afterCommit`), so a rolled-back request sends nothing. The worker
 * still re-checks the invitation (a resend may rotate the token first). A queue
 * failure after commit is logged by the tenancy plugin; the inviter can resend.
 */
async function queueInvitationMail(
  client: PoolClient,
  scope: MemberScope,
  row: repo.InvitationRow,
  token: string,
  inviterUserId: string,
): Promise<void> {
  const summary = await describeInvitedScope(client, scope.kind, scope.id);
  const [inviter] = await authService.getUserBasics([inviterUserId]);
  const roleNames = (await rbacService.getRolesByIds(client, [...row.roleIds, ...(row.companion?.roleIds ?? [])])).map((role) => role.name);
  const message = renderInvitationEmail({
    to: row.email,
    token,
    fullName: row.fullName,
    inviterName: inviter?.fullName ?? '',
    scopeName: summary?.name ?? '',
    roleNames,
    locale: row.locale,
    expiresAt: row.expiresAt,
    brand: await brandingService.getScopeBrand(client, scope.kind, scope.ref.scopeId),
  });
  const job = { kind: 'invitation' as const, invitationId: row.id, tokenHash: row.tokenHash, message };
  afterCommit(client, async () => {
    await mailQueue.add('invitation', job, { jobId: `invite-${row.id}-${row.sendCount}` });
  });
}

// ----------------------------------------------------------------- roles

/** Loads the roles, checks each fits this scope, and runs T-0701's grant check for `key`. Returns them. */
async function checkRoles(client: PoolClient, scope: MemberScope, actorUserId: string, roleIds: string[], key: PermissionKey) {
  const found = new Map((await rbacService.getRolesByIds(client, roleIds)).map((role) => [role.id, role]));
  const issues: Record<string, FieldIssue[]> = {};
  const notOffered = await rolesNotOffered(client, scope);
  roleIds.forEach((roleId, index) => {
    const problem = roleProblem(found.get(roleId), scope, notOffered);
    if (problem) issues[`roleIds.${index}`] = [problem];
  });
  if (Object.keys(issues).length > 0) rejectRoles(issues);
  const roles = roleIds.map((id) => found.get(id)!);
  for (const role of roles) await rbacService.assertCanManageRoleAt(client, actorUserId, scope.ref, role, key);
  return roles;
}

/** M48: an open invitation that would give this role. */
export async function hasPendingInvitationWithRole(client: PoolClient, scope: MemberScope, roleId: string): Promise<boolean> {
  return repo.hasPendingWithRole(client, scope.kind, scope.id, roleId);
}

// ------------------------------------------------------------- mutations

/**
 * `POST …/invitations`. `companion` (M44, never from a request body) is the CA firm created together with a partner:
 * accepting the partner invitation also grants these firm roles. The inviter must be able to grant them there too.
 */
export async function createInvitation(
  client: PoolClient,
  scope: MemberScope,
  actorUserId: string,
  body: CreateInvitationBody,
  actor: Actor,
  companion?: { firm: MemberScope; roleIds: string[] },
): Promise<Invitation> {
  const roles = await checkRoles(client, scope, actorUserId, body.roleIds, INVITE_KEY);
  if (companion) roles.push(...(await checkRoles(client, companion.firm, actorUserId, companion.roleIds, INVITE_KEY)));

  const pending = await repo.findPendingByEmail(client, scope.kind, scope.id, body.email);
  if (pending) throw new AppError('USERS_INVITATION_PENDING', { invitationId: pending.id });

  // D3: the account is created now (status invited) or left untouched; the response is identical either way.
  const user = await authService.ensureInvitedUser(client, { email: body.email, fullName: body.fullName, phone: body.phone, locale: body.locale ?? null });
  if (!user.created && (await rbacService.listAssignmentsAt(client, scope.ref, user.id)).length > 0) {
    throw new AppError('USERS_ALREADY_MEMBER');
  }
  await assertCanAddUser(client, scope);

  const token = generateInvitationToken();
  const row = await repo.insertInvitation(client, {
    kind: scope.kind,
    scopeId: scope.id,
    email: body.email,
    fullName: body.fullName,
    phone: body.phone,
    roleIds: body.roleIds,
    locale: body.locale ?? null,
    tokenHash: hashToken(token),
    ttlHours: env.INVITE_TTL_HOURS,
    invitedUserId: user.id,
    invitedBy: actorUserId,
    ...(companion ? { companion: { caFirmId: companion.firm.id, roleIds: companion.roleIds } } : {}),
  });
  if (!row) {
    // Lost a race with a concurrent identical invite.
    const raced = await repo.findPendingByEmail(client, scope.kind, scope.id, body.email);
    if (raced) throw new AppError('USERS_INVITATION_PENDING', { invitationId: raced.id });
    throw new AppError('INTERNAL_UNEXPECTED');
  }

  await queueInvitationMail(client, scope, row, token, actorUserId);
  await recordOn(
    client,
    { ...auditEvent(scope, AUDIT_ACTIONS.USER_INVITED, row.id, { emailDomain: emailDomain(row.email), roleSlugs: roles.map((role) => role.slug) }), entityType: 'user_invitation' },
    actor,
  );
  return oneView(client, scope, row);
}

/** `GET …/invitations`. */
export async function listInvitations(client: PoolClient, scope: MemberScope, query: InvitationListQuery): Promise<Paginated<Invitation>> {
  const sort = parseSort(query.sort ?? 'createdAt:desc', SORT, 'createdAt');
  const { rows, total } = await repo.listInvitations(client, {
    kind: scope.kind,
    scopeId: scope.id,
    status: query.status,
    search: query.search,
    sortColumn: sort.column,
    sortDir: sort.dir,
    page: query.page,
    pageSize: query.pageSize,
  });
  return toPaginated(await toViews(client, scope, rows), total, query.page, query.pageSize);
}

async function mustLock(client: PoolClient, scope: MemberScope, invitationId: string): Promise<repo.InvitationRow> {
  const row = await repo.findInScope(client, scope.kind, scope.id, invitationId, { lock: true });
  if (!row) throw new AppError('USERS_INVITATION_NOT_FOUND');
  if (row.status !== 'pending') throw new AppError('USERS_INVITATION_NOT_PENDING');
  return row;
}

/** `POST …/invitations/:invitationId/resend`: rotates the token (the old link dies) and restarts the lifetime. */
export async function resendInvitation(client: PoolClient, scope: MemberScope, actorUserId: string, invitationId: string, actor: Actor): Promise<Invitation> {
  const locked = await mustLock(client, scope, invitationId);
  if (locked.sendCount >= MAX_SENDS) throw new AppError('USERS_INVITATION_SEND_LIMIT', { max: MAX_SENDS });
  // Whoever resends must be able to grant these roles too (fail closed).
  await checkRoles(client, scope, actorUserId, locked.roleIds, INVITE_KEY);

  // An expired invitation gave its seat back; sending it again takes one.
  if (locked.status === 'pending' && locked.isExpired) await assertCanAddUser(client, scope);

  const token = generateInvitationToken();
  const row = await repo.rotateToken(client, locked.id, hashToken(token), env.INVITE_TTL_HOURS);
  if (!row) throw new AppError('USERS_INVITATION_NOT_PENDING');
  await queueInvitationMail(client, scope, row, token, locked.invitedBy);
  await recordOn(
    client,
    { ...auditEvent(scope, AUDIT_ACTIONS.USER_INVITATION_RESENT, row.id, { emailDomain: emailDomain(row.email), sendCount: row.sendCount }), entityType: 'user_invitation' },
    actor,
  );
  return oneView(client, scope, row);
}

/** `POST …/invitations/:invitationId/revoke`. */
export async function revokeInvitation(client: PoolClient, scope: MemberScope, actorUserId: string, invitationId: string, actor: Actor): Promise<Invitation> {
  const locked = await mustLock(client, scope, invitationId);
  // Withdrawing access to a role needs the same authority as granting it (T-0701 D4); roles deleted since are skipped.
  const existing = await rbacService.getRolesByIds(client, locked.roleIds);
  for (const role of existing) await rbacService.assertCanManageRoleAt(client, actorUserId, scope.ref, role, REVOKE_KEY);

  const row = await repo.markRevoked(client, locked.id, actorUserId);
  if (!row) throw new AppError('USERS_INVITATION_NOT_PENDING');
  await recordOn(
    client,
    { ...auditEvent(scope, AUDIT_ACTIONS.USER_INVITATION_REVOKED, row.id, { emailDomain: emailDomain(row.email), roleSlugs: existing.map((role) => role.slug) }), entityType: 'user_invitation' },
    actor,
  );
  return oneView(client, scope, row);
}
