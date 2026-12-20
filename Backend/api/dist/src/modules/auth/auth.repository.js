import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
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
async function runAsUser(userId, fn) {
    return db.transaction(async (tx) => {
        await tx.execute(sql `SELECT set_config('app.user_id', ${userId}, true)`);
        return fn(tx);
    });
}
/** Matches the `lower(email)` unique index (db/schema/identity.ts) — case-insensitive by design. */
export async function findUserByEmail(email) {
    const rows = await db
        .select()
        .from(users)
        .where(sql `lower(${users.email}) = ${email.toLowerCase()}`)
        .limit(1);
    return rows[0];
}
export async function findUserById(userId) {
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    return rows[0];
}
/** T-0702: the profile fields a user edits about themselves. Absent key = unchanged; null clears. */
export async function updateProfile(userId, patch) {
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
export async function findUsersByIds(userIds) {
    if (userIds.length === 0)
        return [];
    return db.select().from(users).where(inArray(users.id, userIds));
}
export async function recordFailedLogin(userId, failedLoginCount, lockedUntil) {
    await db
        .update(users)
        .set({ failedLoginCount, lockedUntil, updatedAt: new Date() })
        .where(eq(users.id, userId));
}
export async function resetFailedLogin(userId) {
    await db
        .update(users)
        .set({ failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date(), updatedAt: new Date() })
        .where(eq(users.id, userId));
}
export async function setPasswordHash(userId, passwordHash) {
    await db.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, userId));
}
export async function setMfaSecret(userId, encryptedSecret) {
    await db
        .update(users)
        .set({ mfaSecret: encryptedSecret, updatedAt: new Date() })
        .where(eq(users.id, userId));
}
export async function enableMfa(userId) {
    await db.update(users).set({ mfaEnabled: true, updatedAt: new Date() }).where(eq(users.id, userId));
}
export async function disableMfa(userId) {
    await db
        .update(users)
        .set({ mfaEnabled: false, mfaSecret: null, updatedAt: new Date() })
        .where(eq(users.id, userId));
}
export async function findSessionByRefreshHash(refreshTokenHash) {
    return db.transaction(async (tx) => {
        await tx.execute(sql `SELECT set_config('app.session_lookup_hash', ${refreshTokenHash}, true)`);
        const rows = await tx
            .select()
            .from(userSessions)
            .where(or(eq(userSessions.refreshTokenHash, refreshTokenHash), eq(userSessions.previousRefreshTokenHash, refreshTokenHash)))
            .limit(1);
        const session = rows[0];
        if (!session)
            return undefined;
        return { session, matched: session.refreshTokenHash === refreshTokenHash ? 'current' : 'previous' };
    });
}
export async function findSessionById(sessionId, userId) {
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
export async function rotateRefreshTokenAtomic(sessionId, userId, presentedHash, newHash) {
    return runAsUser(userId, async (tx) => {
        const rows = await tx
            .update(userSessions)
            .set({
            previousRefreshTokenHash: sql `${userSessions.refreshTokenHash}`,
            refreshTokenHash: newHash,
            refreshRotatedAt: sql `now()`,
            lastSeenAt: sql `now()`,
        })
            .where(and(eq(userSessions.id, sessionId), eq(userSessions.refreshTokenHash, presentedHash), isNull(userSessions.revokedAt)))
            .returning({ id: userSessions.id });
        return rows.length > 0;
    });
}
/**
 * T-0605 D1 — rotate when the presented token is the previous one, still
 * inside the grace window. The window is not extended: `previous_*` and
 * `refresh_rotated_at` stay as they were.
 */
export async function rotateWithinGrace(sessionId, userId, presentedHash, newHash, graceSeconds) {
    return runAsUser(userId, async (tx) => {
        const rows = await tx
            .update(userSessions)
            .set({ refreshTokenHash: newHash, lastSeenAt: sql `now()` })
            .where(and(eq(userSessions.id, sessionId), eq(userSessions.previousRefreshTokenHash, presentedHash), isNull(userSessions.revokedAt), sql `${userSessions.refreshRotatedAt} > now() - ${graceSeconds} * interval '1 second'`))
            .returning({ id: userSessions.id });
        return rows.length > 0;
    });
}
export async function touchLastSeen(sessionId, userId) {
    await runAsUser(userId, async (tx) => {
        await tx.update(userSessions).set({ lastSeenAt: new Date() }).where(eq(userSessions.id, sessionId));
    });
}
export async function markSessionExpired(sessionId, userId) {
    await runAsUser(userId, async (tx) => {
        await tx
            .update(userSessions)
            .set({ revokedAt: new Date(), revokedReason: 'expired' })
            .where(eq(userSessions.id, sessionId));
    });
}
/**
 * The login supersede transaction (design doc §3.3, steps 1-4): revoke every
 * other live session for the user, then insert the new one, all inside one
 * database transaction. The Redis cleanup and pub/sub publish that follow
 * happen AFTER this commits — that ordering is the caller's job
 * (auth.service.ts), not this repository's.
 */
export async function createSessionSuperseding(input, 
/** T-0703: join a transaction the caller already holds (invitation acceptance); the caller commits. */
client) {
    if (client)
        return createSessionIn(drizzle(client, { schema }), input);
    return db.transaction((tx) => createSessionIn(tx, input));
}
async function createSessionIn(tx, input) {
    // Forced RLS on user_sessions requires app.user_id to be set in this
    // transaction before either statement below — see runAsUser's doc
    // comment. Login is authenticated by this point (password/MFA already
    // verified in auth.service.ts), so input.userId is the row owner.
    await tx.execute(sql `SELECT set_config('app.user_id', ${input.userId}, true)`);
    const superseded = await tx
        .update(userSessions)
        .set({ revokedAt: new Date(), revokedReason: 'superseded' })
        .where(and(eq(userSessions.userId, input.userId), isNull(userSessions.revokedAt)))
        .returning({ id: userSessions.id });
    const [inserted] = await tx
        .insert(userSessions)
        .values({
        userId: input.userId,
        refreshTokenHash: input.refreshTokenHash,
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
export async function revokeAllSessions(userId, reason) {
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
export async function revokeSession(sessionId, userId, reason) {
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
export async function listLiveSessions(userId) {
    return runAsUser(userId, (tx) => tx
        .select()
        .from(userSessions)
        .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt))));
}
export async function insertRecoveryCodes(userId, codeHashes) {
    if (codeHashes.length === 0)
        return;
    await db.insert(userMfaRecoveryCodes).values(codeHashes.map((codeHash) => ({ userId, codeHash })));
}
export async function findUnusedRecoveryCodeByHash(userId, codeHash) {
    const rows = await db
        .select()
        .from(userMfaRecoveryCodes)
        .where(and(eq(userMfaRecoveryCodes.userId, userId), eq(userMfaRecoveryCodes.codeHash, codeHash), isNull(userMfaRecoveryCodes.usedAt)))
        .limit(1);
    return rows[0];
}
export async function markRecoveryCodeUsed(id) {
    await db.update(userMfaRecoveryCodes).set({ usedAt: new Date() }).where(eq(userMfaRecoveryCodes.id, id));
}
export async function deleteAllRecoveryCodes(userId) {
    await db.delete(userMfaRecoveryCodes).where(eq(userMfaRecoveryCodes.userId, userId));
}
/**
 * The user for `email` (case-insensitive), creating an `invited` one (no password)
 * when none exists. An existing user is NEVER modified. `created` says which happened.
 */
export async function ensureInvitedUser(client, input) {
    const inserted = await client.query(`INSERT INTO users (email, full_name, phone, locale, status)
     VALUES ($1, $2, $3, $4, 'invited')
     ON CONFLICT DO NOTHING
     RETURNING id`, [input.email, input.fullName, input.phone, input.locale]);
    if (inserted.rows[0])
        return { id: inserted.rows[0].id, created: true };
    const existing = await client.query('SELECT id FROM users WHERE lower(email) = lower($1)', [input.email]);
    if (!existing.rows[0])
        throw new Error('ensureInvitedUser: the user vanished between insert and select');
    return { id: existing.rows[0].id, created: false };
}
/**
 * Sets the first password of an `invited` account and activates it. Guarded so it
 * can only ever apply to an account that has no password yet; returns whether it did.
 */
export async function setInitialPassword(client, userId, passwordHash, fullName) {
    const { rowCount } = await client.query(`UPDATE users
        SET password_hash = $2, status = 'active', full_name = COALESCE($3, full_name), updated_at = now()
      WHERE id = $1 AND status = 'invited' AND password_hash IS NULL`, [userId, passwordHash, fullName]);
    return rowCount === 1;
}
//# sourceMappingURL=auth.repository.js.map