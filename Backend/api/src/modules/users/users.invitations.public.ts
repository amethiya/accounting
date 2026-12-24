import type { AcceptInvitationBody, LookupInvitationResponse } from '@books/shared';
import type { PoolClient } from 'pg';

import * as repo from './users.invitations.repository.js';
import { describeInvitedScope } from './users.invitations.service.js';
import * as membersRepo from './users.members.repository.js';
import { takeAfterCommit, trackRequestClient } from '../../common/after-commit.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { pool } from '../../db/client.js';
import { redisConnection } from '../../jobs/queues.js';
import { hashesMatch, hashToken } from '../../lib/tokens.js';
import { recordOn } from '../audit/audit.service.js';
import * as authService from '../auth/auth.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import { describeScope } from '../tenancy/tenancy.service.js';
import { setSessionVars } from '../tenancy/tenancy.session.js';

/**
 * The two PUBLIC invitation calls, lookup and accept, plus the mail worker's
 * deliverability check (T-0703 D6). They have no `request.pg`, so each runs in
 * its own transaction under a temporary PLATFORM session, solely to find the
 * invitation by its token hash. Before anything is granted, accept narrows the
 * session to the invited company or firm, so the writes are checked by that
 * tenant's own RLS. This is the one audited place where a public call touches
 * `user_invitations`.
 *
 * Failure shape: an unknown, malformed, expired, revoked or used token is ONE
 * reason (`USERS_INVITATION_INVALID`), so the response is no oracle for which.
 * The token and its hash are never logged or audited.
 */

export interface PublicMeta {
  userAgent: string | null;
  ipAddress: string | null;
  requestId: string;
}

const RATE_LIMIT_PER_MINUTE = 10;

/** Increments the counter and sets its TTL on first use, atomically on the Redis server. */
const INCR_WITH_TTL_LUA = `local c = redis.call('INCR', KEYS[1])
if c == 1 or redis.call('TTL', KEYS[1]) < 0 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return c`;

/** Second limiter (the first is the route's per-IP one): attempts per token hash, so a leaked link cannot be hammered from many addresses. */
async function limitByToken(tokenHash: string): Promise<void> {
  const key = `rl:invitation:${tokenHash}`;
  // One atomic step: INCR then EXPIRE as two commands leaves a key with no TTL (a permanent lock) if the process dies between them.
  const count = Number(await redisConnection.eval(INCR_WITH_TTL_LUA, 1, key, 60));
  if (count > RATE_LIMIT_PER_MINUTE) throw new AppError('USERS_INVITATION_RATE_LIMITED');
}

async function beginPlatform(client: PoolClient, userId: string | null = null): Promise<void> {
  await client.query('BEGIN');
  await setSessionVars(client, { userId, scopeType: 'platform', companyId: null, partnerId: null, caFirmId: null });
}

async function platformRead<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await beginPlatform(client);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

function invalid(): AppError {
  return new AppError('USERS_INVITATION_INVALID');
}

/** The usable invitation for a token, or `USERS_INVITATION_INVALID`. The stored hash is re-compared in constant time. */
async function findUsable(client: PoolClient, tokenHash: string, lock = false): Promise<repo.InvitationRow> {
  const row = await repo.findByTokenHash(client, tokenHash, { lock });
  if (!row || !hashesMatch(row.tokenHash, tokenHash) || row.status !== 'pending' || row.isExpired) throw invalid();
  return row;
}

// ---------------------------------------------------------------- lookup

export async function lookupInvitation(token: string): Promise<LookupInvitationResponse> {
  const tokenHash = hashToken(token);
  await limitByToken(tokenHash);
  return platformRead(async (client) => {
    const row = await findUsable(client, tokenHash);
    const summary = await describeInvitedScope(client, row.scopeType, row.scopeId);
    const [inviter] = await authService.getUserBasics([row.invitedBy]);
    const account = await authService.getInvitedAccountState(row.invitedUserId);
    if (!summary || !account) throw invalid();
    const roles = await rbacService.getRolesByIds(client, [...row.roleIds, ...(row.companion?.roleIds ?? [])]);
    return {
      scopeType: row.scopeType,
      scopeName: summary.name,
      inviterName: inviter?.fullName ?? '',
      email: row.email,
      fullName: row.fullName,
      roles: roles.map((role) => ({ slug: role.slug, name: role.name })),
      accountExists: account.hasPassword,
      mfaRequired: account.mfaEnabled,
      expiresAt: row.expiresAt.toISOString(),
    };
  });
}

// ---------------------------------------------------------------- accept

const STALE_REASONS = new Set(['RBAC_AUTHORITY_MISSING', 'RBAC_ROLE_EXCEEDS_GRANTOR', 'RBAC_ROLE_SCOPE_MISMATCH', 'RBAC_ROLE_NOT_FOUND', 'RBAC_ACTOR_REQUIRED']);

/** Narrows the transaction's RLS session to one tenant. */
async function enterScope(client: PoolClient, userId: string, scopeType: membersRepo.MembershipKind, scopeId: string): Promise<void> {
  await setSessionVars(client, {
    userId,
    scopeType,
    companyId: scopeType === 'company' ? scopeId : null,
    partnerId: scopeType === 'partner' ? scopeId : null,
    caFirmId: scopeType === 'ca_firm' ? scopeId : null,
  });
}

/** Grants `roleIds` at one scope on the inviter's CURRENT authority and records the membership. Returns the role slugs. */
async function joinScope(
  client: PoolClient,
  userId: string,
  scopeType: membersRepo.MembershipKind,
  scopeKey: string,
  roleIds: string[],
  inviter: { userId: string; ip: string; requestId: string },
): Promise<string[]> {
  const scopeId = scopeType === 'platform' ? null : scopeKey;
  const roles = await rbacService.getRolesByIds(client, roleIds);
  if (roles.length !== roleIds.length || roles.some((role) => role.scopeType !== scopeType)) throw new AppError('USERS_INVITATION_STALE');
  const already = new Set((await rbacService.listAssignmentsAt(client, { scopeType, scopeId }, userId)).map((a) => a.roleId));
  for (const role of roles) {
    if (already.has(role.id)) continue;
    try {
      await rbacService.assignRole(client, userId, { roleId: role.id, scopeType, scopeId }, inviter, 'users.create');
    } catch (err) {
      if (err instanceof AppError && STALE_REASONS.has(err.reason)) throw new AppError('USERS_INVITATION_STALE');
      throw err;
    }
  }
  await membersRepo.markActive(client, scopeType, scopeKey, userId);
  return roles.map((role) => role.slug);
}

export async function acceptInvitation(body: AcceptInvitationBody, meta: PublicMeta) {
  const tokenHash = hashToken(body.token);
  await limitByToken(tokenHash);

  // 1. Who is this for? (read only)
  const preview = await platformRead((client) => findUsable(client, tokenHash));
  const account = await authService.getInvitedAccountState(preview.invitedUserId);
  if (!account) throw invalid();

  // 2. Prove who they are. An existing account is a login (password, lockout, MFA); the invite link alone never grants access to one.
  const isNewAccount = !account.hasPassword;
  if (isNewAccount) {
    if (account.status !== 'invited') throw invalid();
  } else {
    await authService.verifyCredentialsForUser(preview.invitedUserId, body.password, body.mfaCode, meta);
  }

  // 3. One transaction: re-check, grant, activate, consume the token, create the session.
  const client = await pool.connect();
  let started: authService.StartedSession;
  let user: { id: string; email: string; fullName: string; mfaEnabled: boolean };
  let scope: { scopeType: membersRepo.MembershipKind; scopeId: string | null };
  trackRequestClient(client);
  try {
    await beginPlatform(client);
    const row = await findUsable(client, tokenHash, true);
    scope = { scopeType: row.scopeType, scopeId: row.scopeType === 'platform' ? null : row.scopeId };

    const summary = await describeInvitedScope(client, row.scopeType, row.scopeId);
    if (!summary) throw invalid();
    if (!summary.active) throw new AppError('USERS_INVITATION_SCOPE_INACTIVE');

    // Narrow to the invited tenant for everything below (D6).
    await enterScope(client, row.invitedUserId, row.scopeType, row.scopeId);

    // Authority may have changed since the invite: the inviter must still be able to grant every role (T-0701).
    const actor = { userId: row.invitedBy, ip: meta.ipAddress ?? '', requestId: meta.requestId };

    if (isNewAccount) {
      authService.refuseOwnLogin(body.password, row.email);
      const done = await authService.setInitialPassword(client, row.invitedUserId, body.password, body.fullName ?? null);
      if (!done) throw invalid();
    }

    const roleSlugs: string[] = [];
    if (row.companion) {
      // M44: the partner owner's CA firm, under that firm's own session, then back to the partner.
      const firm = await describeScope(client, { scopeType: 'ca_firm', scopeId: row.companion.caFirmId });
      if (!firm?.active) throw new AppError('USERS_INVITATION_SCOPE_INACTIVE');
      await enterScope(client, row.invitedUserId, 'ca_firm', row.companion.caFirmId);
      roleSlugs.push(...(await joinScope(client, row.invitedUserId, 'ca_firm', row.companion.caFirmId, row.companion.roleIds, actor)));
      await enterScope(client, row.invitedUserId, row.scopeType, row.scopeId);
    }
    roleSlugs.unshift(...(await joinScope(client, row.invitedUserId, row.scopeType, row.scopeId, row.roleIds, actor)));
    if (!(await repo.markAccepted(client, row.id))) throw invalid();
    await recordOn(
      client,
      {
        action: AUDIT_ACTIONS.USER_INVITATION_ACCEPTED,
        scopeType: row.scopeType,
        scopeId: scope.scopeId,
        ...(row.scopeType === 'company' ? { companyId: row.scopeId } : {}),
        entityType: 'user_invitation',
        entityId: row.id,
        summary: { emailDomain: row.email.split('@')[1]?.toLowerCase() ?? '', roleSlugs, newAccount: isNewAccount },
      },
      { userId: row.invitedUserId, ip: meta.ipAddress ?? '', requestId: meta.requestId },
    );

    // `account` was read before this transaction; a new account's name is the one just written on the transaction's client.
    user = {
      id: row.invitedUserId,
      email: account.email,
      fullName: isNewAccount ? (body.fullName ?? account.fullName) : account.fullName,
      mfaEnabled: account.mfaEnabled,
    };
    // The invitation page is in the web portal, where an owner works as their CA firm.
    if (row.companion) scope = { scopeType: 'ca_firm', scopeId: row.companion.caFirmId };
    started = await authService.startSession(user, meta, client);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    takeAfterCommit(client);
    client.release();
    throw err;
  }
  client.release();

  // Committed: permission caches cleared (T-0708), then Redis registry, supersede notices and audit.
  for (const action of takeAfterCommit(client)) {
    try {
      await action();
    } catch {
      /* the permission cache has a TTL backstop */
    }
  }
  return started.finish({ scope: { scopeType: scope.scopeType, scopeId: scope.scopeId } });
}

// ---------------------------------------------------------------- worker

/** The mail worker's check (D8): send only if the invitation is still pending, unexpired, and holds exactly the hash the job was rendered for. */
export async function shouldDeliverInvitation(invitationId: string, tokenHash: string): Promise<boolean> {
  return platformRead(async (client) => {
    const row = await repo.findById(client, invitationId);
    return row !== null && row.status === 'pending' && !row.isExpired && hashesMatch(row.tokenHash, tokenHash);
  });
}
