import { localeCode } from '@books/shared';
import { authenticator } from 'otplib';
import { authAuditEvent, buildActor, recordAudit } from './audit.js';
import * as repo from './auth.repository.js';
import { deriveDeviceLabel } from './device-label.js';
import { decryptMfaSecret, encryptMfaSecret } from './mfa-crypto.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { consumeMfaCode, deleteSession, getSessionEntry, publishSessionRevoked, registerSession, } from '../../lib/session-events.js';
import { generateRecoveryCode, generateRefreshToken, hashToken, REFRESH_REUSE_GRACE_SECONDS, REFRESH_TOKEN_TTL_SECONDS, } from '../../lib/tokens.js';
import * as rbacService from '../rbac/rbac.service.js';
/**
 * Auth business logic (T-0204, T-0201). Registration is invite-only (open
 * question #11, closed by T-0703): the invitation token, its lifecycle and the
 * accept flow live in modules/users; this module exposes only the identity
 * pieces acceptance needs (`verifyCredentialsForUser`, `setInitialPassword`,
 * `startSession`, `ensureInvitedUser`) without exposing its repository.
 */
const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
/** Maps this module's RequestMeta (userAgent/ipAddress/requestId) onto audit.ts's ActorContext (ip/requestId) shape. */
function actorContext(meta) {
    return { ip: meta.ipAddress, ...(meta.requestId !== undefined ? { requestId: meta.requestId } : {}) };
}
function invalidCredentials() {
    // Deliberately identical for "no such user" and "wrong password" — do not
    // let a caller enumerate which part failed.
    return new AppError('AUTH_INVALID_CREDENTIALS');
}
async function resolveDefaultScope(userId) {
    const assignments = await rbacService.listMyAssignments(userId);
    if (assignments.length !== 1) {
        // Zero assignments: nothing to resolve. More than one: ambiguous — the
        // client must pick a scope explicitly (e.g. via X-Company-Id) before
        // permissions can mean anything, exactly like every other endpoint that
        // needs `request.tenancy` (HANDOFF §5.4).
        return null;
    }
    const only = assignments[0];
    if (!only)
        return null;
    return { scopeType: only.scopeType, scopeId: only.scopeId };
}
async function permissionsForScope(userId, scope) {
    if (!scope)
        return [];
    return rbacService.getEffectivePermissions(userId, scope.scopeType, scope.scopeId);
}
export async function login(email, password, mfaCode, meta) {
    const user = await repo.findUserByEmail(email);
    if (!user) {
        // No such user — same outward error as a wrong password (no enumeration).
        throw invalidCredentials();
    }
    await verifyCredentials(user, password, mfaCode, meta);
    return (await startSession(user, meta)).finish();
}
/**
 * Password, lockout and MFA for an account that is signing in (T-0703: shared by
 * login and invitation acceptance for an existing account). Failed attempts are
 * counted and the account locked on its own connection, so they persist even
 * when the surrounding request later rolls back. Throws `AUTH_*` on any failure;
 * on success resets the failed-attempt counter.
 */
async function verifyCredentials(user, password, mfaCode, meta) {
    if (!user.passwordHash) {
        // An invited user who never set a password — same outward error (no enumeration).
        throw invalidCredentials();
    }
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
        await recordAudit(authAuditEvent(AUDIT_ACTIONS.LOGIN_FAILED, { entityType: 'user', entityId: user.id, summary: { reason: 'locked' } }), buildActor(actorContext(meta), user.id));
        throw new AppError('AUTH_ACCOUNT_LOCKED');
    }
    if (user.status !== 'active') {
        throw invalidCredentials();
    }
    const passwordOk = await verifyPassword(user.passwordHash, password);
    if (!passwordOk) {
        const failedCount = user.failedLoginCount + 1;
        const lockedUntil = failedCount >= MAX_FAILED_LOGIN_ATTEMPTS ? new Date(Date.now() + LOCKOUT_DURATION_MS) : null;
        await repo.recordFailedLogin(user.id, failedCount, lockedUntil);
        await recordAudit(authAuditEvent(AUDIT_ACTIONS.LOGIN_FAILED, { entityType: 'user', entityId: user.id, summary: { reason: 'bad_password' } }), buildActor(actorContext(meta), user.id));
        throw invalidCredentials();
    }
    if (user.mfaEnabled) {
        if (!mfaCode) {
            throw new AppError('AUTH_MFA_REQUIRED');
        }
        const mfaOk = await verifyMfaCode(user.id, user.mfaSecret, mfaCode);
        if (!mfaOk) {
            await recordAudit(authAuditEvent(AUDIT_ACTIONS.LOGIN_FAILED, { entityType: 'user', entityId: user.id, summary: { reason: 'bad_mfa' } }), buildActor(actorContext(meta), user.id));
            throw invalidCredentials();
        }
    }
    await repo.resetFailedLogin(user.id);
}
/**
 * T-0703: `verifyCredentials` for a user known by id. Deliberately takes no
 * transaction client (unlike the ticket's sketch): the failed-attempt counter
 * and lockout must survive the rollback of the acceptance that follows.
 */
export async function verifyCredentialsForUser(userId, password, mfaCode, meta) {
    const user = await repo.findUserById(userId);
    if (!user)
        throw invalidCredentials();
    await verifyCredentials(user, password, mfaCode, meta);
}
/**
 * The supersede-and-issue path of a sign-in (design doc §3.3), shared by login
 * and invitation acceptance. Without `client` the session row is written in its
 * own transaction; with one, on that client, and the caller commits before `finish()`.
 */
export async function startSession(user, meta, client) {
    const refreshToken = generateRefreshToken();
    const deviceLabel = deriveDeviceLabel(meta.userAgent);
    const { newSessionId, supersededIds } = await repo.createSessionSuperseding({
        userId: user.id,
        refreshTokenHash: hashToken(refreshToken),
        deviceLabel,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
    }, client);
    return {
        async finish(options) {
            // Redis after the DB commit (design doc §3.3's ordering: a crash between
            // the two leaves a session revoked-in-DB-but-live-in-Redis, which the next
            // login repairs; the reverse order would leave Redis dead but the refresh
            // path still thinking the session is alive).
            await registerSession(newSessionId, {
                userId: user.id,
                email: user.email,
                issuedAt: new Date().toISOString(),
                deviceLabel,
            });
            for (const sid of supersededIds) {
                await deleteSession(sid);
                await publishSessionRevoked(sid, 'superseded');
            }
            const defaultScope = options?.scope ?? (await resolveDefaultScope(user.id));
            const permissions = await permissionsForScope(user.id, defaultScope);
            await recordAudit(authAuditEvent(AUDIT_ACTIONS.LOGIN, { entityType: 'user', entityId: user.id }), buildActor(actorContext(meta), user.id));
            for (const sid of supersededIds) {
                await recordAudit(authAuditEvent(AUDIT_ACTIONS.SESSION_REVOKED, {
                    entityType: 'user_session',
                    entityId: sid,
                    summary: { reason: 'superseded' },
                }), buildActor(actorContext(meta), user.id));
            }
            return {
                accessTokenPayload: { sub: user.id, sid: newSessionId },
                refreshToken,
                user: { id: user.id, email: user.email, fullName: user.fullName, mfaEnabled: user.mfaEnabled },
                defaultScope,
                permissions,
            };
        },
    };
}
/**
 * T-0703: the user for `email`, creating an `invited` one when none exists
 * (never modifying an existing user), on the invitation request's transaction.
 */
export async function ensureInvitedUser(client, input) {
    return repo.ensureInvitedUser(client, input);
}
/** T-0703: sets the first password of an invited account and activates it, on the caller's transaction. False when the account already has one. */
export async function setInitialPassword(client, userId, password, fullName) {
    return repo.setInitialPassword(client, userId, await hashPassword(password), fullName);
}
/** T-0703: what the invitation pages need to know about the invited account. Identity only: no hash, no secret. */
export async function getInvitedAccountState(userId) {
    const user = await repo.findUserById(userId);
    if (!user)
        return null;
    return { hasPassword: user.passwordHash !== null, mfaEnabled: user.mfaEnabled, status: user.status, fullName: user.fullName, email: user.email };
}
async function verifyMfaCode(userId, encryptedSecret, code) {
    if (!encryptedSecret)
        return false;
    const secret = decryptMfaSecret(encryptedSecret);
    const valid = authenticator.verify({ token: code, secret });
    if (!valid)
        return false;
    // Replay guard (design doc consumeMfaCode): a code stays valid for its
    // whole time-step window, so accept each one at most once.
    return consumeMfaCode(userId, code);
}
function rejectRefresh(log, branch, reason, session) {
    // T-0605 D4. Deliberately carries no token and no hash.
    log.info({ branch, ...(session ? { sessionId: session.id } : {}), ...(session?.revokedReason ? { revokedReason: session.revokedReason } : {}) }, 'auth.refresh.rejected');
    throw new AppError(reason);
}
export async function refresh(presentedToken, log) {
    const presentedHash = hashToken(presentedToken);
    const newRefreshToken = generateRefreshToken();
    const newHash = hashToken(newRefreshToken);
    let lookup = await repo.findSessionByRefreshHash(presentedHash);
    // D2: at most two attempts — the second only after losing a rotation race.
    for (let attempt = 0; attempt < 2; attempt++) {
        if (!lookup)
            return rejectRefresh(log, 'not_found', 'SESSION_NOT_ACTIVE');
        const { session, matched } = lookup;
        if (session.revokedAt) {
            // Design doc §3.4: a superseded device cannot silently mint a new access token.
            return rejectRefresh(log, 'revoked', session.revokedReason === 'superseded' ? 'SESSION_SUPERSEDED' : 'SESSION_NOT_ACTIVE', session);
        }
        if (session.expiresAt.getTime() < Date.now()) {
            await repo.markSessionExpired(session.id, session.userId);
            await deleteSession(session.id);
            return rejectRefresh(log, 'expired', 'SESSION_EXPIRED', session);
        }
        // Confirm the Redis registry still has it too — a session revoked by an
        // admin (or by a later login racing this refresh) must not be extended.
        const entry = await getSessionEntry(session.id);
        if (!entry)
            return rejectRefresh(log, 'registry_missing', 'SESSION_NOT_ACTIVE', session);
        let rotated;
        if (matched === 'current') {
            rotated = await repo.rotateRefreshTokenAtomic(session.id, session.userId, presentedHash, newHash);
        }
        else {
            rotated = await repo.rotateWithinGrace(session.id, session.userId, presentedHash, newHash, REFRESH_REUSE_GRACE_SECONDS);
            if (!rotated)
                return rejectRefresh(log, 'grace_expired', 'SESSION_NOT_ACTIVE', session);
        }
        if (rotated) {
            // Refresh the registry entry's TTL along with the token rotation, and its
            // issuedAt so a rotated token is not silently longer-lived than intended.
            await registerSession(session.id, { ...entry, issuedAt: new Date().toISOString() });
            return {
                accessTokenPayload: { sub: session.userId, sid: session.id },
                refreshToken: newRefreshToken,
            };
        }
        // Lost the race to a concurrent rotation: re-read and take the grace path
        // if the presented token is now the previous one.
        lookup = await repo.findSessionByRefreshHash(presentedHash);
    }
    return rejectRefresh(log, 'grace_expired', 'SESSION_NOT_ACTIVE', lookup?.session);
}
export async function logout(sessionId, userId, meta) {
    const revoked = await repo.revokeSession(sessionId, userId, 'logout');
    if (revoked) {
        await deleteSession(sessionId);
        await publishSessionRevoked(sessionId, 'logout');
        await recordAudit(authAuditEvent(AUDIT_ACTIONS.LOGOUT, { entityType: 'user_session', entityId: sessionId }), buildActor(actorContext(meta), userId));
    }
}
async function revokeEverySessionFor(userId, reason, meta) {
    const revokedIds = await repo.revokeAllSessions(userId, reason);
    for (const sid of revokedIds) {
        await deleteSession(sid);
        await publishSessionRevoked(sid, reason);
        await recordAudit(authAuditEvent(AUDIT_ACTIONS.SESSION_REVOKED, { entityType: 'user_session', entityId: sid, summary: { reason } }), buildActor(actorContext(meta), userId));
    }
}
export async function changePassword(userId, currentPassword, newPassword, meta) {
    const user = await repo.findUserById(userId);
    if (!user || !user.passwordHash) {
        throw new AppError('AUTH_USER_NOT_FOUND');
    }
    const ok = await verifyPassword(user.passwordHash, currentPassword);
    if (!ok) {
        throw new AppError('AUTH_PASSWORD_INCORRECT');
    }
    const newHash = await hashPassword(newPassword);
    await repo.setPasswordHash(userId, newHash);
    // Design doc §6 / T-0204 AC4: revokes every session, including the one
    // that made the change — the caller must log in again.
    await revokeEverySessionFor(userId, 'password_change', meta);
    await recordAudit(authAuditEvent(AUDIT_ACTIONS.PASSWORD_CHANGED, { entityType: 'user', entityId: userId }), buildActor(actorContext(meta), userId));
}
/** Generates a new TOTP secret and stores it encrypted, but does NOT enable MFA yet — verify() does that. */
export async function enrollMfa(userId, email) {
    const secret = authenticator.generateSecret();
    await repo.setMfaSecret(userId, encryptMfaSecret(secret));
    const otpauthUrl = authenticator.keyuri(email, 'BooksERP', secret);
    return { otpauthUrl, secret };
}
export async function verifyMfaEnrollment(userId, code, meta) {
    const user = await repo.findUserById(userId);
    if (!user?.mfaSecret) {
        throw new AppError('AUTH_MFA_ENROLLMENT_NOT_STARTED');
    }
    const secret = decryptMfaSecret(user.mfaSecret);
    const valid = authenticator.verify({ token: code, secret });
    if (!valid) {
        throw new AppError('AUTH_MFA_CODE_INVALID');
    }
    await repo.enableMfa(userId);
    await repo.deleteAllRecoveryCodes(userId);
    const codes = Array.from({ length: 10 }, () => generateRecoveryCode());
    await repo.insertRecoveryCodes(userId, codes.map(hashToken));
    await recordAudit(authAuditEvent(AUDIT_ACTIONS.MFA_ENABLED, { entityType: 'user', entityId: userId }), buildActor(actorContext(meta), userId));
    return codes;
}
export async function disableMfa(userId, password, meta) {
    const user = await repo.findUserById(userId);
    if (!user || !user.passwordHash) {
        throw new AppError('AUTH_USER_NOT_FOUND');
    }
    const ok = await verifyPassword(user.passwordHash, password);
    if (!ok) {
        throw new AppError('AUTH_PASSWORD_INCORRECT');
    }
    await repo.disableMfa(userId);
    await repo.deleteAllRecoveryCodes(userId);
    // Design doc §6: MFA reset revokes every session, including this one.
    await revokeEverySessionFor(userId, 'mfa_reset', meta);
    await recordAudit(authAuditEvent(AUDIT_ACTIONS.MFA_DISABLED, { entityType: 'user', entityId: userId }), buildActor(actorContext(meta), userId));
}
/** A stored value that is not (or is no longer) a supported language reads as "follow the default". */
function storedLocale(value) {
    const parsed = localeCode.safeParse(value);
    return parsed.success ? parsed.data : null;
}
export async function getMe(userId) {
    const user = await repo.findUserById(userId);
    if (!user)
        throw new AppError('AUTH_USER_NOT_FOUND');
    return { id: user.id, email: user.email, fullName: user.fullName, mfaEnabled: user.mfaEnabled, locale: storedLocale(user.locale) };
}
function toProfile(user) {
    return {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        locale: storedLocale(user.locale),
        mfaEnabled: user.mfaEnabled,
    };
}
/** `GET /me/profile`. */
export async function getProfile(userId) {
    const user = await repo.findUserById(userId);
    if (!user)
        throw new AppError('AUTH_USER_NOT_FOUND');
    return toProfile(user);
}
/**
 * `PATCH /me/profile`: name, mobile number and language of the caller's own
 * account, never anyone else's (the id is the session's). The audit summary
 * lists the changed field NAMES only; a phone number never reaches the log.
 */
export async function updateProfile(userId, body, meta) {
    const current = await repo.findUserById(userId);
    if (!current)
        throw new AppError('AUTH_USER_NOT_FOUND');
    const changed = [];
    if (body.fullName !== undefined && body.fullName !== current.fullName)
        changed.push('fullName');
    if (body.phone !== undefined && body.phone !== current.phone)
        changed.push('phone');
    if (body.locale !== undefined && body.locale !== current.locale)
        changed.push('locale');
    if (changed.length === 0)
        return toProfile(current);
    const updated = await repo.updateProfile(userId, {
        ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
        ...(body.locale !== undefined ? { locale: body.locale } : {}),
    });
    if (!updated)
        throw new AppError('AUTH_USER_NOT_FOUND');
    await recordAudit(authAuditEvent(AUDIT_ACTIONS.PROFILE_UPDATED, { entityType: 'user', entityId: userId, summary: { fields: changed } }), buildActor(actorContext(meta), userId));
    return toProfile(updated);
}
/**
 * T-0702: name, contact and account status for a set of users, for modules that
 * list people (users). Identity data only: no hashes, secrets or sessions.
 */
export async function getUserBasics(userIds) {
    const rows = await repo.findUsersByIds([...new Set(userIds)]);
    return rows.map((row) => ({ id: row.id, email: row.email, fullName: row.fullName, phone: row.phone, status: row.status }));
}
/**
 * B2 fix. `repo.listLiveSessions` / `repo.findSessionById` / `repo.revokeSession`
 * run their query with `app.user_id` set to the *target* user (see
 * `auth.repository.ts`'s `runAsUser` doc comment) — that is what lets
 * `user_sessions_own_or_platform`'s RLS policy see the row at all for a
 * cross-user admin call, since the policy's only non-platform branch is
 * "the row's owner". Previously nothing checked that the *caller* was
 * actually entitled to act on that target before reaching the repository —
 * `rbac.plugin`'s `users.view`/`users.edit` check only proves the caller
 * holds that permission in *their own* acting scope, never that the target
 * user belongs to it. That gap is what let a company-scoped caller read a
 * platform Super Admin's live session by guessing/knowing their user id.
 *
 * Fixed the same way B1 fixes `assignRole`: the caller's real assignments
 * decide what they may reach — platform scope reaches every user; any other
 * scope only reaches a user who holds that exact scope themselves too
 * (matches the "platform staff read sessions through an endpoint that runs
 * in platform scope" intent documented in migration
 * 0001_rls_and_audit_guards.sql:153-155, generalized to the company/partner/
 * ca_firm case the same way `hasReachableScope` already generalizes B1/B3).
 */
async function assertCanAdministerSessions(actorTenancy, targetUserId) {
    if (actorTenancy.scopeType === 'platform')
        return;
    const targetAssignments = await rbacService.listMyAssignments(targetUserId);
    const inScope = targetAssignments.some((assignment) => assignment.scopeType === actorTenancy.scopeType && assignment.scopeId === actorTenancy.scopeId);
    if (!inScope) {
        // Same shape as "not found" rather than a distinguishing 403 — do not
        // confirm to a caller outside the scope that a session/user even exists.
        throw new AppError('AUTH_SESSION_NOT_FOUND');
    }
}
export async function listSessions(userId, actorTenancy) {
    await assertCanAdministerSessions(actorTenancy, userId);
    const rows = await repo.listLiveSessions(userId);
    return rows.map((row) => ({
        id: row.id,
        deviceLabel: row.deviceLabel,
        userAgent: row.userAgent,
        ipAddress: row.ipAddress,
        createdAt: row.createdAt,
        lastSeenAt: row.lastSeenAt,
    }));
}
export async function adminRevokeSession(userId, sessionId, meta, actorUserId, actorTenancy) {
    await assertCanAdministerSessions(actorTenancy, userId);
    const session = await repo.findSessionById(sessionId, userId);
    if (!session || session.userId !== userId) {
        throw new AppError('AUTH_SESSION_NOT_FOUND');
    }
    const revoked = await repo.revokeSession(sessionId, userId, 'admin');
    if (revoked) {
        await deleteSession(sessionId);
        await publishSessionRevoked(sessionId, 'admin');
        await recordAudit(authAuditEvent(AUDIT_ACTIONS.SESSION_REVOKED, {
            entityType: 'user_session',
            entityId: sessionId,
            summary: { reason: 'admin', targetUserId: userId },
        }), buildActor(actorContext(meta), actorUserId));
    }
}
//# sourceMappingURL=auth.service.js.map