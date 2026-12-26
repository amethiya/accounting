import type { SignInItem } from '@books/shared';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type { InferSelectModel } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { PoolClient } from 'pg';

import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { db } from '../../db/client.js';
import * as schema from '../../db/schema/index.js';
import { userMfaRecoveryCodes, userSessions, users } from '../../db/schema/index.js';

/**
 * Data access for the auth module (T-0204 / T-0201). Nothing here decides
 * anything — business rules (lockout thresholds, MFA logic, session
 * supersede ordering) live in auth.service.ts / sessions.service.ts.
 */

/**
 * `user_sessions` carries forced RLS keyed to `app.user_id`
 * (db/migrations/0001_rls_and_audit_guards.sql, policy
 * `user_sessions_own_or_platform`): every statement against it must run on a
 * connection that has `set_config('app.user_id', <owner>, true)` applied in
 * the same transaction. The global `db` object (bound to the shared,
 * unscoped pool) never has that set, so a bare `db.select()/.update()`
 * against this table is silently filtered to zero rows and a bare
 * `db.insert()` is rejected outright — the latter is what produced the 500
 * on login.
 *
 * `plugins/tenancy.plugin.ts` sets the same variable per-request on
 * `request.pg`, but only for routes that already have `request.auth` —
 * `/auth/login` and `/auth/refresh` are `public: true` and run before that
 * plugin attaches anything. So this module opens its own short-lived
 * transaction per call instead of depending on `request.pg`, scoped to the
 * id of the user who owns the row being touched (known to every caller in
 * auth.service.ts before it reaches the repository).
 */
async function runAsUser<T>(
  userId: string,
  fn: (tx: NodePgDatabase<typeof schema>) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.user_id', ${userId}, true)`);
    return fn(tx);
  });
}

export type UserRow = InferSelectModel<typeof users>;
export type SessionRow = InferSelectModel<typeof userSessions>;

/** Matches the `lower(email)` unique index (db/schema/identity.ts) — case-insensitive by design. */
export async function findUserByEmail(email: string): Promise<UserRow | undefined> {
  const rows = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${email.toLowerCase()}`)
    .limit(1);
  return rows[0];
}

export async function findUserById(userId: string): Promise<UserRow | undefined> {
  const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return rows[0];
}

/** T-0702: the profile fields a user edits about themselves. Absent key = unchanged; null clears. */
export async function updateProfile(
  userId: string,
  patch: { fullName?: string; phone?: string | null; locale?: string | null },
): Promise<UserRow | undefined> {
  const rows = await db
    .update(users)
    .set({
      ...(patch.fullName !== undefined ? { fullName: patch.fullName } : {}),
      ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
      ...(patch.locale !== undefined ? { locale: patch.locale } : {}),
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning();
  return rows[0];
}

export async function findUsersByIds(userIds: string[]): Promise<UserRow[]> {
  if (userIds.length === 0) return [];
  return db.select().from(users).where(inArray(users.id, userIds));
}

/**
 * Counts a password attempt BEFORE the password is checked, in one statement, so guesses sent together are all counted.
 * The attempt that reaches `max` locks the account. False while it is locked. A lock that has ended starts a new count.
 */
export async function reservePasswordAttempt(userId: string, max: number, lockSeconds: number): Promise<boolean> {
  const count = sql`CASE WHEN ${users.lockedUntil} IS NULL THEN ${users.failedLoginCount} + 1 ELSE 1 END`;
  const rows = await db
    .update(users)
    .set({
      failedLoginCount: count,
      lockedUntil: sql`CASE WHEN ${count} >= ${max} THEN now() + ${lockSeconds} * interval '1 second' END`,
      updatedAt: new Date(),
    })
    .where(and(eq(users.id, userId), or(isNull(users.lockedUntil), sql`${users.lockedUntil} <= now()`)))
    .returning({ id: users.id });
  return rows.length > 0;
}

/** Takes back one counted attempt: the password was right, but the sign-in still needs a code or a new password. */
export async function releasePasswordAttempt(userId: string): Promise<void> {
  await db
    .update(users)
    .set({ failedLoginCount: sql`greatest(${users.failedLoginCount} - 1, 0)`, lockedUntil: null, updatedAt: new Date() })
    .where(eq(users.id, userId));
}

export async function clearFailedAttempts(userId: string, signedIn: boolean): Promise<void> {
  await db
    .update(users)
    .set({ failedLoginCount: 0, lockedUntil: null, ...(signedIn ? { lastLoginAt: new Date() } : {}), updatedAt: new Date() })
    .where(eq(users.id, userId));
}

export async function setPasswordHash(userId: string, passwordHash: string): Promise<void> {
  await db.update(users).set({ passwordHash, passwordExpiresAt: null, updatedAt: new Date() }).where(eq(users.id, userId));
}

export async function setMfaSecret(userId: string, encryptedSecret: string): Promise<void> {
  await db
    .update(users)
    .set({ mfaSecret: encryptedSecret, updatedAt: new Date() })
    .where(eq(users.id, userId));
}

export async function enableMfa(userId: string): Promise<void> {
  await db.update(users).set({ mfaEnabled: true, updatedAt: new Date() }).where(eq(users.id, userId));
}

export async function disableMfa(userId: string): Promise<void> {
  await db
    .update(users)
    .set({ mfaEnabled: false, mfaSecret: null, updatedAt: new Date() })
    .where(eq(users.id, userId));
}

/**
 * B4 fix (was: NOT YET RLS-SAFE, docs/open-questions.md #10). The caller does
 * not know which user the presented refresh token belongs to until this
 * query returns, so there is no `app.user_id` value to scope the connection
 * with ahead of time — unlike every other function in this file, it cannot
 * be wrapped in `runAsUser`.
 *
 * The raw refresh token is a random, unguessable 256-bit credential
 * (lib/tokens.ts) — presenting its hash *is* how identity gets established
 * here, the same bootstrap shape as `findUserByEmail` above (deliberately
 * un-RLS'd because `users` carries no RLS) and `isCompanyAssigned`
 * (deliberately un-RLS'd because `user_role_assignments` carries no RLS).
 * `user_sessions` does carry forced RLS, so instead of bypassing it this sets
 * one transaction-local session variable, `app.session_lookup_hash`, to
 * exactly the hash being looked up, and relies on a narrow additional policy
 * (`user_sessions_refresh_lookup`, migration
 * 0003_session_refresh_lookup.sql) that permits SELECT only when a row's own
 * `refresh_token_hash` equals that variable. It cannot be reused to browse
 * the table — it only ever unlocks the one row whose hash the caller already
 * supplied — and `is_local = true` (`set_config`'s third argument) ties it to
 * this transaction the same way `runAsUser` ties `app.user_id`.
 */
export interface RefreshLookup {
  session: SessionRow;
  /** Which of the row's two hashes the presented token matched (T-0605 D1). */
  matched: 'current' | 'previous';
}

export async function findSessionByRefreshHash(refreshTokenHash: string): Promise<RefreshLookup | undefined> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.session_lookup_hash', ${refreshTokenHash}, true)`);
    const rows = await tx
      .select()
      .from(userSessions)
      .where(
        or(
          eq(userSessions.refreshTokenHash, refreshTokenHash),
          eq(userSessions.previousRefreshTokenHash, refreshTokenHash),
        ),
      )
      .limit(1);
    const session = rows[0];
    if (!session) return undefined;
    return { session, matched: session.refreshTokenHash === refreshTokenHash ? 'current' : 'previous' };
  });
}

export async function findSessionById(sessionId: string, userId: string): Promise<SessionRow | undefined> {
  return runAsUser(userId, async (tx) => {
    const rows = await tx.select().from(userSessions).where(eq(userSessions.id, sessionId)).limit(1);
    return rows[0];
  });
}

/**
 * T-0605 D2 — compare-and-swap rotation. Succeeds only if `presentedHash` is
 * still the session's current hash and the session is live; the old current
 * hash moves to `previous_refresh_token_hash`. Returns false when another
 * request rotated (or revoked) first.
 */
export async function rotateRefreshTokenAtomic(
  sessionId: string,
  userId: string,
  presentedHash: string,
  newHash: string,
): Promise<boolean> {
  return runAsUser(userId, async (tx) => {
    const rows = await tx
      .update(userSessions)
      .set({
        previousRefreshTokenHash: sql`${userSessions.refreshTokenHash}`,
        refreshTokenHash: newHash,
        refreshRotatedAt: sql`now()`,
        lastSeenAt: sql`now()`,
      })
      .where(
        and(
          eq(userSessions.id, sessionId),
          eq(userSessions.refreshTokenHash, presentedHash),
          isNull(userSessions.revokedAt),
        ),
      )
      .returning({ id: userSessions.id });
    return rows.length > 0;
  });
}

/**
 * T-0605 D1 — rotate when the presented token is the previous one, still
 * inside the grace window. The window is not extended: `previous_*` and
 * `refresh_rotated_at` stay as they were.
 */
export async function rotateWithinGrace(
  sessionId: string,
  userId: string,
  presentedHash: string,
  newHash: string,
  graceSeconds: number,
): Promise<boolean> {
  return runAsUser(userId, async (tx) => {
    const rows = await tx
      .update(userSessions)
      .set({ refreshTokenHash: newHash, lastSeenAt: sql`now()` })
      .where(
        and(
          eq(userSessions.id, sessionId),
          eq(userSessions.previousRefreshTokenHash, presentedHash),
          isNull(userSessions.revokedAt),
          sql`${userSessions.refreshRotatedAt} > now() - ${graceSeconds} * interval '1 second'`,
        ),
      )
      .returning({ id: userSessions.id });
    return rows.length > 0;
  });
}

export async function touchLastSeen(sessionId: string, userId: string): Promise<void> {
  await runAsUser(userId, async (tx) => {
    await tx.update(userSessions).set({ lastSeenAt: new Date() }).where(eq(userSessions.id, sessionId));
  });
}

export async function markSessionExpired(sessionId: string, userId: string): Promise<void> {
  await runAsUser(userId, async (tx) => {
    await tx
      .update(userSessions)
      .set({ revokedAt: new Date(), revokedReason: 'expired' })
      .where(eq(userSessions.id, sessionId));
  });
}

export interface CreateSessionInput {
  userId: string;
  refreshTokenHash: string;
  /** A sign-in ends only the older session of the same kind (T-6101). */
  client: 'web' | 'phone';
  deviceLabel: string | null;
  userAgent: string | null;
  ipAddress: string | null;
  expiresAt: Date;
}

/**
 * The login supersede transaction (design doc §3.3, steps 1-4): revoke every
 * other live session of the same kind (web or phone) for the user, then insert the new one, all inside one
 * database transaction. The Redis cleanup and pub/sub publish that follow
 * happen AFTER this commits — that ordering is the caller's job
 * (auth.service.ts), not this repository's.
 */
export async function createSessionSuperseding(
  input: CreateSessionInput,
  /** T-0703: join a transaction the caller already holds (invitation acceptance); the caller commits. */
  client?: PoolClient,
): Promise<{ newSessionId: string; supersededIds: string[] }> {
  if (client) return createSessionIn(drizzle(client, { schema }), input);
  return db.transaction((tx) => createSessionIn(tx, input));
}

async function createSessionIn(
  tx: Pick<NodePgDatabase<typeof schema>, 'execute' | 'update' | 'insert'>,
  input: CreateSessionInput,
): Promise<{ newSessionId: string; supersededIds: string[] }> {
  // Forced RLS on user_sessions requires app.user_id to be set in this
  // transaction before either statement below — see runAsUser's doc
  // comment. Login is authenticated by this point (password/MFA already
  // verified in auth.service.ts), so input.userId is the row owner.
  await tx.execute(sql`SELECT set_config('app.user_id', ${input.userId}, true)`);

  const superseded = await tx
    .update(userSessions)
    .set({ revokedAt: new Date(), revokedReason: 'superseded' })
    .where(and(eq(userSessions.userId, input.userId), eq(userSessions.client, input.client), isNull(userSessions.revokedAt)))
    .returning({ id: userSessions.id });

  const [inserted] = await tx
    .insert(userSessions)
    .values({
      userId: input.userId,
      refreshTokenHash: input.refreshTokenHash,
      client: input.client,
      deviceLabel: input.deviceLabel,
      userAgent: input.userAgent,
      ipAddress: input.ipAddress,
      expiresAt: input.expiresAt,
    })
    .returning({ id: userSessions.id });

  if (!inserted) {
    throw new Error('Failed to insert new session row');
  }

  return { newSessionId: inserted.id, supersededIds: superseded.map((row) => row.id) };
}

/** Revokes every live session for a user (password change / MFA reset, §6). Returns the revoked ids. */
export async function revokeAllSessions(
  userId: string,
  reason: 'password_change' | 'mfa_reset' | 'admin' | 'logout',
): Promise<string[]> {
  return runAsUser(userId, async (tx) => {
    const rows = await tx
      .update(userSessions)
      .set({ revokedAt: new Date(), revokedReason: reason })
      .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)))
      .returning({ id: userSessions.id });
    return rows.map((row) => row.id);
  });
}

/**
 * Revokes exactly one session, if it is still live. Returns whether it
 * actually revoked anything. `userId` scopes the RLS connection to the
 * session's owner — for `logout` that is the caller themselves; for `admin`
 * (auth.service.ts's adminRevokeSession) it is the *target* user, since that
 * endpoint's cross-user authorization is already the `users.edit` permission
 * check in rbac.plugin, not RLS's row-ownership predicate.
 */
export async function revokeSession(
  sessionId: string,
  userId: string,
  reason: 'logout' | 'admin',
): Promise<boolean> {
  return runAsUser(userId, async (tx) => {
    const rows = await tx
      .update(userSessions)
      .set({ revokedAt: new Date(), revokedReason: reason })
      .where(and(eq(userSessions.id, sessionId), isNull(userSessions.revokedAt)))
      .returning({ id: userSessions.id });
    return rows.length > 0;
  });
}

/** Live sessions only — what a user could plausibly choose to terminate. */
export async function listLiveSessions(userId: string): Promise<SessionRow[]> {
  return runAsUser(userId, (tx) =>
    tx
      .select()
      .from(userSessions)
      .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt))),
  );
}

export interface SignInWindow {
  userId: string;
  /** Only what happened from here on, up to `to`. */
  from: Date;
  to: Date | null;
}
export interface SignInRow {
  id: string;
  userId: string;
  at: Date;
  result: SignInItem['result'];
  failure: SignInItem['failure'];
  device: string | null;
  ipAddress: string | null;
  endedAt: Date | null;
  end: SignInItem['end'];
  total: number;
}

/**
 * Sign-ins and failed tries of the people named, newest first (T-6507). Reads other people's sessions, so it runs with
 * platform reach in a transaction of its own; the caller decides whose, and between which moments.
 */
export async function listSignIns(windows: SignInWindow[], filter: { result: string | null; dateFrom: string | null; dateTo: string | null; limit: number; offset: number }): Promise<SignInRow[]> {
  if (windows.length === 0) return [];
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.scope_type', 'platform', true)`);
    const { rows } = await tx.execute(sql`
      WITH who AS (
        SELECT * FROM jsonb_to_recordset(${JSON.stringify(windows)}::jsonb) AS w("userId" uuid, "from" timestamptz, "to" timestamptz)
      ), events AS (
        SELECT s.id::text AS id, s.user_id, s.created_at AS at, 'signed_in' AS result, NULL::text AS failure, s.device_label AS device, host(s.ip_address) AS ip,
               COALESCE(s.revoked_at, CASE WHEN s.expires_at <= now() THEN s.expires_at END) AS ended_at,
               COALESCE(s.revoked_reason::text, CASE WHEN s.expires_at <= now() THEN 'expired' END) AS ended_by
          FROM user_sessions s JOIN who w ON w."userId" = s.user_id AND s.created_at >= w."from" AND (w."to" IS NULL OR s.created_at <= w."to")
        UNION ALL
        SELECT a.id::text, w."userId", a.occurred_at, 'failed', a.summary->>'reason', a.summary->>'device', host(a.actor_ip), NULL, NULL
          FROM audit_log a JOIN who w ON a.entity_id = w."userId"::text AND a.occurred_at >= w."from" AND (w."to" IS NULL OR a.occurred_at <= w."to")
         WHERE a.entity_type = 'user' AND a.action = ${AUDIT_ACTIONS.LOGIN_FAILED}
      )
      SELECT id, user_id AS "userId", at, result, failure, device, ip AS "ipAddress", ended_at AS "endedAt", ended_by AS "end", count(*) OVER ()::int AS total
        FROM events
       WHERE (${filter.result}::text IS NULL OR result = ${filter.result})
         AND (${filter.dateFrom}::date IS NULL OR (at AT TIME ZONE 'Asia/Kolkata')::date >= ${filter.dateFrom}::date)
         AND (${filter.dateTo}::date IS NULL OR (at AT TIME ZONE 'Asia/Kolkata')::date <= ${filter.dateTo}::date)
       ORDER BY at DESC, id
       LIMIT ${filter.limit} OFFSET ${filter.offset}`);
    return rows as unknown as SignInRow[];
  });
}

export async function insertRecoveryCodes(userId: string, codeHashes: string[]): Promise<void> {
  if (codeHashes.length === 0) return;
  await db.insert(userMfaRecoveryCodes).values(codeHashes.map((codeHash) => ({ userId, codeHash })));
}

/** Uses up a recovery code. False when it is unknown or already used, also when two sign-ins send it at the same moment. */
export async function useRecoveryCode(userId: string, codeHash: string): Promise<boolean> {
  const rows = await db
    .update(userMfaRecoveryCodes)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(userMfaRecoveryCodes.userId, userId),
        eq(userMfaRecoveryCodes.codeHash, codeHash),
        isNull(userMfaRecoveryCodes.usedAt),
      ),
    )
    .returning({ id: userMfaRecoveryCodes.id });
  return rows.length > 0;
}

export async function deleteAllRecoveryCodes(userId: string): Promise<void> {
  await db.delete(userMfaRecoveryCodes).where(eq(userMfaRecoveryCodes.userId, userId));
}

// ------------------------------------------------------- invitations (T-0703)
// These run on the CALLER'S transaction client (the invitation request's, or the
// public accept transaction's), so a rollback also removes the user they created.

export interface InvitedUserInput {
  email: string;
  fullName: string;
  phone: string;
  locale: string | null;
}

/**
 * The user for `email` (case-insensitive), creating an `invited` one (no password)
 * when none exists. An existing user is NEVER modified. `created` says which happened.
 */
export async function ensureInvitedUser(client: PoolClient, input: InvitedUserInput): Promise<{ id: string; created: boolean }> {
  const inserted = await client.query<{ id: string }>(
    `INSERT INTO users (email, full_name, phone, locale, status)
     VALUES ($1, $2, $3, $4, 'invited')
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [input.email, input.fullName, input.phone, input.locale],
  );
  if (inserted.rows[0]) return { id: inserted.rows[0].id, created: true };
  const existing = await client.query<{ id: string }>('SELECT id FROM users WHERE lower(email) = lower($1)', [input.email]);
  if (!existing.rows[0]) throw new Error('ensureInvitedUser: the user vanished between insert and select');
  return { id: existing.rows[0].id, created: false };
}

/**
 * Sets the first password of an `invited` account and activates it. Guarded so it
 * can only ever apply to an account that has no password yet; returns whether it did.
 */
export async function setInitialPassword(client: PoolClient, userId: string, passwordHash: string, fullName: string | null): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE users
        SET password_hash = $2, status = 'active', full_name = COALESCE($3, full_name), updated_at = now()
      WHERE id = $1 AND status = 'invited' AND password_hash IS NULL`,
    [userId, passwordHash, fullName],
  );
  return rowCount === 1;
}

/**
 * An account whose first password was made by someone else, on the caller's transaction. Null when the email is already
 * used; the existing account is never touched.
 */
export async function insertSharedAccount(
  client: PoolClient,
  input: { email: string; fullName: string; phone: string | null; passwordHash: string; expiresAt: Date },
): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO users (email, full_name, phone, status, password_hash, password_expires_at)
     VALUES ($1, $2, $3, 'active', $4, $5)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [input.email, input.fullName, input.phone, input.passwordHash, input.expiresAt],
  );
  return rows[0]?.id ?? null;
}

/** Replaces the password by a starting password, and lifts a lock-out. */
export async function setStartingPassword(client: PoolClient, userId: string, passwordHash: string, expiresAt: Date): Promise<void> {
  await client.query(
    `UPDATE users SET password_hash = $2, password_expires_at = $3, failed_login_count = 0, locked_until = NULL, updated_at = now() WHERE id = $1`,
    [userId, passwordHash, expiresAt],
  );
}

/** On the caller's transaction, so an account made a moment ago in it is found too. */
export async function findUserIdByEmail(client: PoolClient, email: string): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>('SELECT id FROM users WHERE lower(email) = lower($1)', [email]);
  return rows[0]?.id ?? null;
}

/** M46: `suspended` = the platform stopped this person's sign-in. Somebody who never set a password goes back to `invited`. */
export async function setSignInAllowed(client: PoolClient, userId: string, allowed: boolean): Promise<boolean> {
  const { rowCount } = await client.query(
    allowed
      ? `UPDATE users SET status = CASE WHEN password_hash IS NULL THEN 'invited' ELSE 'active' END::user_status, updated_at = now() WHERE id = $1 AND status IN ('suspended', 'disabled')`
      : `UPDATE users SET status = 'suspended', updated_at = now() WHERE id = $1 AND status IN ('active', 'invited')`,
    [userId],
  );
  return (rowCount ?? 0) > 0;
}

export async function unlockAccount(client: PoolClient, userId: string): Promise<boolean> {
  const { rowCount } = await client.query('UPDATE users SET locked_until = NULL, failed_login_count = 0, updated_at = now() WHERE id = $1 AND locked_until > now()', [userId]);
  return (rowCount ?? 0) > 0;
}
