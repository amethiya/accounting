import type { InferSelectModel } from 'drizzle-orm';
import type { PoolClient } from 'pg';
import { userMfaRecoveryCodes, userSessions, users } from '../../db/schema/index.js';
export type UserRow = InferSelectModel<typeof users>;
export type SessionRow = InferSelectModel<typeof userSessions>;
export type RecoveryCodeRow = InferSelectModel<typeof userMfaRecoveryCodes>;
/** Matches the `lower(email)` unique index (db/schema/identity.ts) — case-insensitive by design. */
export declare function findUserByEmail(email: string): Promise<UserRow | undefined>;
export declare function findUserById(userId: string): Promise<UserRow | undefined>;
/** T-0702: the profile fields a user edits about themselves. Absent key = unchanged; null clears. */
export declare function updateProfile(userId: string, patch: {
    fullName?: string;
    phone?: string | null;
    locale?: string | null;
}): Promise<UserRow | undefined>;
export declare function findUsersByIds(userIds: string[]): Promise<UserRow[]>;
export declare function recordFailedLogin(userId: string, failedLoginCount: number, lockedUntil: Date | null): Promise<void>;
export declare function resetFailedLogin(userId: string): Promise<void>;
export declare function setPasswordHash(userId: string, passwordHash: string): Promise<void>;
export declare function setMfaSecret(userId: string, encryptedSecret: string): Promise<void>;
export declare function enableMfa(userId: string): Promise<void>;
export declare function disableMfa(userId: string): Promise<void>;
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
export declare function findSessionByRefreshHash(refreshTokenHash: string): Promise<RefreshLookup | undefined>;
export declare function findSessionById(sessionId: string, userId: string): Promise<SessionRow | undefined>;
/**
 * T-0605 D2 — compare-and-swap rotation. Succeeds only if `presentedHash` is
 * still the session's current hash and the session is live; the old current
 * hash moves to `previous_refresh_token_hash`. Returns false when another
 * request rotated (or revoked) first.
 */
export declare function rotateRefreshTokenAtomic(sessionId: string, userId: string, presentedHash: string, newHash: string): Promise<boolean>;
/**
 * T-0605 D1 — rotate when the presented token is the previous one, still
 * inside the grace window. The window is not extended: `previous_*` and
 * `refresh_rotated_at` stay as they were.
 */
export declare function rotateWithinGrace(sessionId: string, userId: string, presentedHash: string, newHash: string, graceSeconds: number): Promise<boolean>;
export declare function touchLastSeen(sessionId: string, userId: string): Promise<void>;
export declare function markSessionExpired(sessionId: string, userId: string): Promise<void>;
export interface CreateSessionInput {
    userId: string;
    refreshTokenHash: string;
    deviceLabel: string | null;
    userAgent: string | null;
    ipAddress: string | null;
    expiresAt: Date;
}
/**
 * The login supersede transaction (design doc §3.3, steps 1-4): revoke every
 * other live session for the user, then insert the new one, all inside one
 * database transaction. The Redis cleanup and pub/sub publish that follow
 * happen AFTER this commits — that ordering is the caller's job
 * (auth.service.ts), not this repository's.
 */
export declare function createSessionSuperseding(input: CreateSessionInput, 
/** T-0703: join a transaction the caller already holds (invitation acceptance); the caller commits. */
client?: PoolClient): Promise<{
    newSessionId: string;
    supersededIds: string[];
}>;
/** Revokes every live session for a user (password change / MFA reset, §6). Returns the revoked ids. */
export declare function revokeAllSessions(userId: string, reason: 'password_change' | 'mfa_reset' | 'admin' | 'logout'): Promise<string[]>;
/**
 * Revokes exactly one session, if it is still live. Returns whether it
 * actually revoked anything. `userId` scopes the RLS connection to the
 * session's owner — for `logout` that is the caller themselves; for `admin`
 * (auth.service.ts's adminRevokeSession) it is the *target* user, since that
 * endpoint's cross-user authorization is already the `users.edit` permission
 * check in rbac.plugin, not RLS's row-ownership predicate.
 */
export declare function revokeSession(sessionId: string, userId: string, reason: 'logout' | 'admin'): Promise<boolean>;
/** Live sessions only — what a user could plausibly choose to terminate. */
export declare function listLiveSessions(userId: string): Promise<SessionRow[]>;
export declare function insertRecoveryCodes(userId: string, codeHashes: string[]): Promise<void>;
export declare function findUnusedRecoveryCodeByHash(userId: string, codeHash: string): Promise<RecoveryCodeRow | undefined>;
export declare function markRecoveryCodeUsed(id: string): Promise<void>;
export declare function deleteAllRecoveryCodes(userId: string): Promise<void>;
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
export declare function ensureInvitedUser(client: PoolClient, input: InvitedUserInput): Promise<{
    id: string;
    created: boolean;
}>;
/**
 * Sets the first password of an `invited` account and activates it. Guarded so it
 * can only ever apply to an account that has no password yet; returns whether it did.
 */
export declare function setInitialPassword(client: PoolClient, userId: string, passwordHash: string, fullName: string | null): Promise<boolean>;
