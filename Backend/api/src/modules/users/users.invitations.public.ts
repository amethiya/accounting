import type { AcceptInvitationBody, LookupInvitationResponse } from '@books/shared';
import type { PoolClient } from 'pg';

import * as repo from './users.invitations.repository.js';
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
    const summary = await describeScope(client, { scopeType: row.scopeType, scopeId: row.scopeId });
    const [inviter] = await authService.getUserBasics([row.invitedBy]);
    const account = await authService.getInvitedAccountState(row.invitedUserId);
    if (!summary || !account) throw invalid();
    const roles = await rbacService.getRolesByIds(client, row.roleIds);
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
  let scope: { scopeType: 'company' | 'ca_firm'; scopeId: string };
  trackRequestClient(client);
  try {
    await beginPlatform(client);
    const row = await findUsable(client, tokenHash, true);
    scope = { scopeType: row.scopeType, scopeId: row.scopeId };

    const summary = await describeScope(client, scope);
    if (!summary) throw invalid();
    if (!summary.active) throw new AppError('USERS_INVITATION_SCOPE_INACTIVE');

    // Narrow to the invited tenant for everything below (D6).
    await setSessionVars(client, {
      userId: row.invitedUserId,
      scopeType: row.scopeType === 'company' ? 'company' : 'ca_firm',
      companyId: row.scopeType === 'company' ? row.scopeId : null,
      partnerId: null,
      caFirmId: row.scopeType === 'ca_firm' ? row.scopeId : null,
    });

    // Authority may have changed since the invite: the inviter must still be able to grant every role (T-0701).
    const roles = await rbacService.getRolesByIds(client, row.roleIds);
    if (roles.length !== row.roleIds.length || roles.some((role) => role.scopeType !== row.scopeType)) throw new AppError('USERS_INVITATION_STALE');
    const actor = { userId: row.invitedBy, ip: meta.ipAddress ?? '', requestId: meta.requestId };
    const ref = { scopeType: row.scopeType, scopeId: row.scopeId } as const;
    const already = new Set((await rbacService.listAssignmentsAt(client, ref, row.invitedUserId)).map((a) => a.roleId));

    if (isNewAccount) {
      const done = await authService.setInitialPassword(client, row.invitedUserId, body.password, body.fullName ?? null);
      if (!done) throw invalid();
    }

    for (const role of roles) {
      if (already.has(role.id)) continue;
      try {
        await rbacService.assignRole(client, row.invitedUserId, { roleId: role.id, scopeType: row.scopeType, scopeId: row.scopeId }, actor, 'users.create');
      } catch (err) {
        if (err instanceof AppError && STALE_REASONS.has(err.reason)) throw new AppError('USERS_INVITATION_STALE');
        throw err;
      }
    }

    await membersRepo.markActive(client, row.scopeType, row.scopeId, row.invitedUserId);
    if (!(await repo.markAccepted(client, row.id))) throw invalid();
    await recordOn(
      client,
      {
        action: AUDIT_ACTIONS.USER_INVITATION_ACCEPTED,
        scopeType: row.scopeType,
        scopeId: row.scopeId,
        ...(row.scopeType === 'company' ? { companyId: row.scopeId } : {}),
        entityType: 'user_invitation',
        entityId: row.id,
        summary: { emailDomain: row.email.split('@')[1]?.toLowerCase() ?? '', roleSlugs: roles.map((role) => role.slug), newAccount: isNewAccount },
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
