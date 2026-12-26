import { canReceiveEmail, isOwnLoginAsPassword, localeCode, type LocaleCode, type UpdateProfileBody } from '@books/shared';
import { authenticator } from 'otplib';
import type { PoolClient } from 'pg';
import QRCode from 'qrcode';

import { authAuditEvent, buildActor, recordAudit } from './audit.js';
import * as repo from './auth.repository.js';
import { deriveDeviceLabel } from './device-label.js';
import { decryptMfaSecret, encryptMfaSecret } from './mfa-crypto.js';
import { afterCommit } from '../../common/after-commit.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { ScopeType, TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import { hashPassword, verifyAgainstNothing, verifyPassword } from '../../lib/password.js';
import {
  consumeMfaCode,
  countUnknownLogin,
  deleteSession,
  dropPasswordReset,
  getSessionEntry,
  publishSessionRevoked,
  registerSession,
  renewSession,
} from '../../lib/session-events.js';
import {
  generateRecoveryCode,
  generateRefreshToken,
  hashToken,
  normalizeRecoveryCode,
  REFRESH_REUSE_GRACE_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
} from '../../lib/tokens.js';
import * as rbacService from '../rbac/rbac.service.js';

/**
 * Auth business logic (T-0204, T-0201). Registration is invite-only (open
 * question #11, closed by T-0703): the invitation token, its lifecycle and the
 * accept flow live in modules/users; this module exposes only the identity
 * pieces acceptance needs (`verifyCredentialsForUser`, `setInitialPassword`,
 * `startSession`, `ensureInvitedUser`) without exposing its repository.
 */

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 15 * 60;

interface RequestMeta {
  userAgent: string | null;
  ipAddress: string | null;
  requestId?: string | undefined;
  /** `phone` for the phone app; everything else is `web`. */
  client?: 'web' | 'phone';
}

/** Maps this module's RequestMeta (userAgent/ipAddress/requestId) onto audit.ts's ActorContext (ip/requestId) shape. */
function actorContext(meta: RequestMeta): { ip?: string | null; requestId?: string } {
  return { ip: meta.ipAddress, ...(meta.requestId !== undefined ? { requestId: meta.requestId } : {}) };
}

const deviceOf = (meta: RequestMeta): string | null => (meta.client === 'phone' ? 'Phone app' : deriveDeviceLabel(meta.userAgent));

function invalidCredentials(): AppError {
  // Deliberately identical for "no such user" and "wrong password" — do not
  // let a caller enumerate which part failed.
  return new AppError('AUTH_INVALID_CREDENTIALS');
}

async function resolveDefaultScope(
  userId: string,
): Promise<{ scopeType: ScopeType; scopeId: string | null } | null> {
  const assignments = await rbacService.listMyAssignments(userId);
  if (assignments.length !== 1) {
    // Zero assignments: nothing to resolve. More than one: ambiguous — the
    // client must pick a scope explicitly (e.g. via X-Company-Id) before
    // permissions can mean anything, exactly like every other endpoint that
    // needs `request.tenancy` (HANDOFF §5.4).
    return null;
  }
  const only = assignments[0];
  if (!only) return null;
  return { scopeType: only.scopeType, scopeId: only.scopeId };
}

async function permissionsForScope(
  userId: string,
  scope: { scopeType: ScopeType; scopeId: string | null } | null,
): Promise<PermissionKey[]> {
  if (!scope) return [];
  return rbacService.getEffectivePermissions(userId, scope.scopeType, scope.scopeId);
}

export interface LoginResult {
  accessTokenPayload: { sub: string; sid: string };
  refreshToken: string;
  user: { id: string; email: string; fullName: string; mfaEnabled: boolean };
  defaultScope: { scopeType: ScopeType; scopeId: string | null } | null;
  permissions: PermissionKey[];
}

export async function login(
  email: string,
  password: string,
  mfaCode: string | undefined,
  meta: RequestMeta,
  newPassword?: string,
): Promise<LoginResult> {
  const user = await repo.findUserByEmail(email);
  if (!user) return refuseAccountThatCannotSignIn(email, password);

  await verifyCredentials(user, password, mfaCode, meta, newPassword);
  return (await startSession(user, meta)).finish();
}

/**
 * Password, lockout and MFA for an account that is signing in (T-0703: shared by
 * login and invitation acceptance for an existing account). Failed attempts are
 * counted and the account locked on its own connection, so they persist even
 * when the surrounding request later rolls back. Throws `AUTH_*` on any failure;
 * on success resets the failed-attempt counter.
 */
async function verifyCredentials(user: repo.UserRow, password: string, mfaCode: string | undefined, meta: RequestMeta, newPassword?: string): Promise<void> {
  // An invited user who never set a password, or one whose sign-in was stopped.
  if (!user.passwordHash || user.status !== 'active') return refuseAccountThatCannotSignIn(user.email, password);

  if (!(await repo.reservePasswordAttempt(user.id, MAX_FAILED_LOGIN_ATTEMPTS, LOCKOUT_SECONDS))) {
    await recordAudit(
      authAuditEvent(AUDIT_ACTIONS.LOGIN_FAILED, { entityType: 'user', entityId: user.id, summary: { reason: 'locked', device: deviceOf(meta) } }),
      buildActor(actorContext(meta), user.id),
    );
    throw new AppError('AUTH_ACCOUNT_LOCKED');
  }

  const passwordOk = await verifyPassword(user.passwordHash, password);
  if (!passwordOk) {
    await recordAudit(
      authAuditEvent(AUDIT_ACTIONS.LOGIN_FAILED, { entityType: 'user', entityId: user.id, summary: { reason: 'bad_password', device: deviceOf(meta) } }),
      buildActor(actorContext(meta), user.id),
    );
    throw invalidCredentials();
  }

  if (user.mfaEnabled) {
    if (!mfaCode) {
      await repo.releasePasswordAttempt(user.id);
      throw new AppError('AUTH_MFA_REQUIRED');
    }
    const mfaOk = await verifyMfaCode(user.id, user.mfaSecret, mfaCode);
    if (!mfaOk) {
      await recordAudit(
        authAuditEvent(AUDIT_ACTIONS.LOGIN_FAILED, { entityType: 'user', entityId: user.id, summary: { reason: 'bad_mfa', device: deviceOf(meta) } }),
        buildActor(actorContext(meta), user.id),
      );
      // The password was right, so say which of the two is wrong.
      throw new AppError('AUTH_MFA_CODE_INVALID');
    }
  }

  // A starting password only proves who the person is; nothing opens until they choose their own.
  if (user.passwordExpiresAt) {
    const refusal =
      user.passwordExpiresAt.getTime() <= Date.now()
        ? 'AUTH_PASSWORD_EXPIRED'
        : newPassword === undefined
          ? 'AUTH_PASSWORD_CHANGE_REQUIRED'
          : newPassword === password
            ? 'AUTH_PASSWORD_SAME'
            : isOwnLoginAsPassword(newPassword, user.email)
              ? 'AUTH_PASSWORD_IS_LOGIN'
              : null;
    if (refusal || newPassword === undefined) {
      await repo.releasePasswordAttempt(user.id);
      throw new AppError(refusal ?? 'AUTH_PASSWORD_CHANGE_REQUIRED');
    }
    await repo.setPasswordHash(user.id, await hashPassword(newPassword));
    await recordAudit(authAuditEvent(AUDIT_ACTIONS.PASSWORD_CHANGED, { entityType: 'user', entityId: user.id }), buildActor(actorContext(meta), user.id));
  }

  await repo.clearFailedAttempts(user.id, true);
}

/**
 * Refuses an email with no account that can sign in exactly as a wrong password is refused: the same work, the same
 * answers and a lock after as many tries, so the answer never tells which emails have accounts.
 */
async function refuseAccountThatCannotSignIn(email: string, password: string): Promise<never> {
  const attempts = await countUnknownLogin(email, LOCKOUT_SECONDS);
  if (attempts > MAX_FAILED_LOGIN_ATTEMPTS) throw new AppError('AUTH_ACCOUNT_LOCKED');
  await verifyAgainstNothing(password);
  throw invalidCredentials();
}

/** Proves that someone already signed in knows the account's password. Wrong tries count towards the same lock as sign-in. */
async function proveCurrentPassword(userId: string, password: string): Promise<repo.UserRow> {
  const user = await repo.findUserById(userId);
  if (!user?.passwordHash) throw new AppError('AUTH_USER_NOT_FOUND');
  if (!(await repo.reservePasswordAttempt(userId, MAX_FAILED_LOGIN_ATTEMPTS, LOCKOUT_SECONDS))) throw new AppError('AUTH_ACCOUNT_LOCKED');
  if (!(await verifyPassword(user.passwordHash, password))) throw new AppError('AUTH_PASSWORD_INCORRECT');
  await repo.clearFailedAttempts(userId, false);
  return user;
}

/**
 * T-0703: `verifyCredentials` for a user known by id. Deliberately takes no
 * transaction client (unlike the ticket's sketch): the failed-attempt counter
 * and lockout must survive the rollback of the acceptance that follows.
 */
export async function verifyCredentialsForUser(userId: string, password: string, mfaCode: string | undefined, meta: RequestMeta): Promise<void> {
  const user = await repo.findUserById(userId);
  if (!user) throw invalidCredentials();
  await verifyCredentials(user, password, mfaCode, meta);
}

export interface StartedSession {
  /**
   * Everything that must happen AFTER the session row is durable: the Redis
   * registry entry, notifying the superseded sessions, the audit trail and
   * the login result. Call it once, after the transaction that holds the row has committed.
   */
  finish(options?: { scope?: { scopeType: ScopeType; scopeId: string | null } }): Promise<LoginResult>;
}

/**
 * The supersede-and-issue path of a sign-in (design doc §3.3), shared by login
 * and invitation acceptance. Without `client` the session row is written in its
 * own transaction; with one, on that client, and the caller commits before `finish()`.
 */
export async function startSession(
  user: { id: string; email: string; fullName: string; mfaEnabled: boolean },
  meta: RequestMeta,
  client?: PoolClient,
): Promise<StartedSession> {
  const refreshToken = generateRefreshToken();
  const sessionKind = meta.client ?? 'web';
  const deviceLabel = deviceOf(meta);
  const { newSessionId, supersededIds } = await repo.createSessionSuperseding(
    {
      userId: user.id,
      refreshTokenHash: hashToken(refreshToken),
      client: sessionKind,
      deviceLabel,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
    },
    client,
  );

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
      // Another sign-in may have ended this session between its COMMIT and the line above, which would have put the
      // entry back. That sign-in's own cleanup covers the opposite order.
      const stored = await repo.findSessionById(newSessionId, user.id);
      if (stored?.revokedAt) await deleteSession(newSessionId);
      for (const sid of supersededIds) {
        await deleteSession(sid);
        await publishSessionRevoked(sid, 'superseded');
      }

      const defaultScope = options?.scope ?? (await resolveDefaultScope(user.id));
      const permissions = await permissionsForScope(user.id, defaultScope);

      await recordAudit(
        authAuditEvent(AUDIT_ACTIONS.LOGIN, { entityType: 'user', entityId: user.id }),
        buildActor(actorContext(meta), user.id),
      );
      for (const sid of supersededIds) {
        await recordAudit(
          authAuditEvent(AUDIT_ACTIONS.SESSION_REVOKED, {
            entityType: 'user_session',
            entityId: sid,
            summary: { reason: 'superseded' },
          }),
          buildActor(actorContext(meta), user.id),
        );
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
export async function ensureInvitedUser(
  client: PoolClient,
  input: { email: string; fullName: string; phone: string; locale: string | null },
): Promise<{ id: string; created: boolean }> {
  return repo.ensureInvitedUser(client, input);
}

/** A password that is only the person's own email or mobile number is as good as none. */
export function refuseOwnLogin(password: string, email: string): void {
  if (isOwnLoginAsPassword(password, email)) throw new AppError('AUTH_PASSWORD_IS_LOGIN');
}

/** T-0703: sets the first password of an invited account and activates it, on the caller's transaction. False when the account already has one. */
export async function setInitialPassword(client: PoolClient, userId: string, password: string, fullName: string | null): Promise<boolean> {
  return repo.setInitialPassword(client, userId, await hashPassword(password), fullName);
}

/** An account for someone an accountant gives a login to. Null when the email or mobile number is already used. */
export async function createSharedAccount(
  client: PoolClient,
  input: { email: string; fullName: string; phone: string | null; password: string; expiresAt: Date },
): Promise<string | null> {
  const { password, ...rest } = input;
  return repo.insertSharedAccount(client, { ...rest, passwordHash: await hashPassword(password) });
}

/** A new starting password. Everyone signed in with the old one is signed out once this is saved. The caller proves its right to do this. */
export async function resetToStartingPassword(client: PoolClient, userId: string, password: string, expiresAt: Date): Promise<void> {
  await repo.setStartingPassword(client, userId, await hashPassword(password), expiresAt);
  afterCommit(client, async () => {
    await dropPasswordReset(userId);
    await revokeEverySessionFor(userId, 'password_change', { userAgent: null, ipAddress: null });
  });
}

/** The account behind an email, for the login screens of the customer portal. No hash, no secret. */
export async function findAccountByEmail(client: PoolClient, email: string): Promise<{ id: string } | null> {
  const id = await repo.findUserIdByEmail(client, email);
  return id ? { id } : null;
}

export interface InvitedAccountState {
  /** False for an account created by an invitation that has not set a password yet. */
  hasPassword: boolean;
  mfaEnabled: boolean;
  status: 'invited' | 'active' | 'suspended' | 'disabled';
  fullName: string;
  email: string;
}

/** T-0703: what the invitation pages need to know about the invited account. Identity only: no hash, no secret. */
export async function getInvitedAccountState(userId: string): Promise<InvitedAccountState | null> {
  const user = await repo.findUserById(userId);
  if (!user) return null;
  return { hasPassword: user.passwordHash !== null, mfaEnabled: user.mfaEnabled, status: user.status, fullName: user.fullName, email: user.email };
}

async function verifyMfaCode(userId: string, encryptedSecret: string | null, code: string): Promise<boolean> {
  if (!/^\d{6}$/.test(code)) return repo.useRecoveryCode(userId, hashToken(normalizeRecoveryCode(code)));
  if (!encryptedSecret) return false;
  const secret = decryptMfaSecret(encryptedSecret);
  const valid = authenticator.verify({ token: code, secret });
  if (!valid) return false;
  // Replay guard (design doc consumeMfaCode): a code stays valid for its
  // whole time-step window, so accept each one at most once.
  return consumeMfaCode(userId, code);
}

export interface RefreshResult {
  accessTokenPayload: { sub: string; sid: string };
  refreshToken: string;
}

/** The slice of a Fastify logger the refresh path needs (never given a token or hash). */
export interface RefreshLogger {
  info(obj: Record<string, unknown>, msg: string): void;
}

type RefreshRejectBranch = 'no_token' | 'not_found' | 'other_user' | 'revoked' | 'expired' | 'registry_missing' | 'grace_expired';

function rejectRefresh(
  log: RefreshLogger,
  branch: RefreshRejectBranch,
  reason: 'SESSION_NOT_ACTIVE' | 'SESSION_EXPIRED' | 'SESSION_SUPERSEDED',
  session?: repo.SessionRow,
): never {
  // T-0605 D4. Deliberately carries no token and no hash.
  log.info(
    { branch, ...(session ? { sessionId: session.id } : {}), ...(session?.revokedReason ? { revokedReason: session.revokedReason } : {}) },
    'auth.refresh.rejected',
  );
  throw new AppError(reason);
}

export async function refresh(presentedToken: string | undefined, log: RefreshLogger, expectedUserId?: string): Promise<RefreshResult> {
  if (!presentedToken) return rejectRefresh(log, 'no_token', 'SESSION_NOT_ACTIVE');
  const presentedHash = hashToken(presentedToken);
  const newRefreshToken = generateRefreshToken();
  const newHash = hashToken(newRefreshToken);

  let lookup = await repo.findSessionByRefreshHash(presentedHash);
  // D2: at most two attempts — the second only after losing a rotation race.
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!lookup) return rejectRefresh(log, 'not_found', 'SESSION_NOT_ACTIVE');
    const { session, matched } = lookup;
    if (expectedUserId !== undefined && session.userId !== expectedUserId) {
      return rejectRefresh(log, 'other_user', 'SESSION_NOT_ACTIVE', session);
    }

    if (session.revokedAt) {
      // Design doc §3.4: a superseded device cannot silently mint a new access token.
      return rejectRefresh(
        log,
        'revoked',
        session.revokedReason === 'superseded' ? 'SESSION_SUPERSEDED' : 'SESSION_NOT_ACTIVE',
        session,
      );
    }

    if (session.expiresAt.getTime() < Date.now()) {
      await repo.markSessionExpired(session.id, session.userId);
      await deleteSession(session.id);
      return rejectRefresh(log, 'expired', 'SESSION_EXPIRED', session);
    }

    // Confirm the Redis registry still has it too — a session revoked by an
    // admin (or by a later login racing this refresh) must not be extended.
    const entry = await getSessionEntry(session.id);
    if (!entry) return rejectRefresh(log, 'registry_missing', 'SESSION_NOT_ACTIVE', session);

    let rotated: boolean;
    if (matched === 'current') {
      rotated = await repo.rotateRefreshTokenAtomic(session.id, session.userId, presentedHash, newHash);
    } else {
      rotated = await repo.rotateWithinGrace(
        session.id,
        session.userId,
        presentedHash,
        newHash,
        REFRESH_REUSE_GRACE_SECONDS,
      );
      if (!rotated) return rejectRefresh(log, 'grace_expired', 'SESSION_NOT_ACTIVE', session);
    }

    if (rotated) {
      // Refresh the registry entry's TTL along with the token rotation, and its
      // issuedAt so a rotated token is not silently longer-lived than intended.
      // Only an entry that is still there: a login that ended this session since
      // the check above has removed it, and it must stay removed.
      const live = await renewSession(session.id, { ...entry, issuedAt: new Date().toISOString() });
      if (!live) {
        const ended = await repo.findSessionById(session.id, session.userId);
        return rejectRefresh(log, 'revoked', ended?.revokedReason === 'superseded' ? 'SESSION_SUPERSEDED' : 'SESSION_NOT_ACTIVE', ended ?? session);
      }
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

export async function logout(sessionId: string, userId: string, meta: RequestMeta): Promise<void> {
  const revoked = await repo.revokeSession(sessionId, userId, 'logout');
  if (revoked) {
    await deleteSession(sessionId);
    await publishSessionRevoked(sessionId, 'logout');
    await recordAudit(
      authAuditEvent(AUDIT_ACTIONS.LOGOUT, { entityType: 'user_session', entityId: sessionId }),
      buildActor(actorContext(meta), userId),
    );
  }
}

async function revokeEverySessionFor(
  userId: string,
  reason: 'password_change' | 'mfa_reset' | 'admin',
  meta: RequestMeta,
  actorUserId: string = userId,
): Promise<void> {
  const revokedIds = await repo.revokeAllSessions(userId, reason);
  for (const sid of revokedIds) {
    await deleteSession(sid);
    await publishSessionRevoked(sid, reason);
    await recordAudit(
      authAuditEvent(AUDIT_ACTIONS.SESSION_REVOKED, { entityType: 'user_session', entityId: sid, summary: { reason } }),
      buildActor(actorContext(meta), actorUserId),
    );
  }
}

export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  meta: RequestMeta,
): Promise<void> {
  const user = await proveCurrentPassword(userId, currentPassword);
  if (newPassword === currentPassword) throw new AppError('AUTH_PASSWORD_SAME');
  refuseOwnLogin(newPassword, user.email);
  const newHash = await hashPassword(newPassword);
  await repo.setPasswordHash(userId, newHash);
  await dropPasswordReset(userId);

  // Design doc §6 / T-0204 AC4: revokes every session, including the one
  // that made the change — the caller must log in again.
  await revokeEverySessionFor(userId, 'password_change', meta);
  await recordAudit(authAuditEvent(AUDIT_ACTIONS.PASSWORD_CHANGED, { entityType: 'user', entityId: userId }), buildActor(actorContext(meta), userId));
}

/** The account a reset link may be made for: it has a password already and signs in with a real email address. */
export async function findUserForReset(email: string): Promise<{ id: string; email: string; fullName: string; locale: string | null } | null> {
  const user = await repo.findUserByEmail(email);
  if (!user?.passwordHash || user.status !== 'active' || !canReceiveEmail(user.email)) return null;
  return { id: user.id, email: user.email, fullName: user.fullName, locale: user.locale };
}

/** Sets the password of someone who opened their reset link, lifts a lock and signs every device out. */
export async function completePasswordReset(userId: string, newPassword: string, meta: RequestMeta): Promise<void> {
  const user = await repo.findUserById(userId);
  if (user?.status !== 'active') throw new AppError('AUTH_RESET_LINK_INVALID');
  refuseOwnLogin(newPassword, user.email);
  await repo.setPasswordHash(userId, await hashPassword(newPassword));
  await repo.clearFailedAttempts(userId, false);
  await dropPasswordReset(userId);
  await revokeEverySessionFor(userId, 'password_change', meta);
  await recordAudit(
    authAuditEvent(AUDIT_ACTIONS.PASSWORD_CHANGED, { entityType: 'user', entityId: userId, summary: { by: 'reset_link' } }),
    buildActor(actorContext(meta), userId),
  );
}

export interface MfaEnrollResult {
  otpauthUrl: string;
  /** The same address as a QR image, a `data:` URI (SVG). */
  qr: string;
  secret: string;
}

/**
 * Generates a new TOTP secret and stores it encrypted, but does NOT enable MFA yet — verify() does that. Asks for the
 * password, and never replaces the secret of an account that has MFA on: it must be turned off first. `appName` is what the
 * authenticator app shows.
 */
export async function enrollMfa(userId: string, password: string, appName: string): Promise<MfaEnrollResult> {
  const { email, mfaEnabled } = await proveCurrentPassword(userId, password);
  if (mfaEnabled) throw new AppError('AUTH_MFA_ALREADY_ENABLED');
  const secret = authenticator.generateSecret();
  await repo.setMfaSecret(userId, encryptMfaSecret(secret));
  const otpauthUrl = authenticator.keyuri(email, appName, secret);
  const svg = await QRCode.toString(otpauthUrl, { type: 'svg', errorCorrectionLevel: 'M', margin: 4 });
  return { otpauthUrl, qr: `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`, secret };
}

export async function verifyMfaEnrollment(userId: string, code: string, meta: RequestMeta): Promise<string[]> {
  const user = await repo.findUserById(userId);
  if (!user?.mfaSecret) {
    throw new AppError('AUTH_MFA_ENROLLMENT_NOT_STARTED');
  }
  if (user.mfaEnabled) throw new AppError('AUTH_MFA_ALREADY_ENABLED');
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

export async function disableMfa(userId: string, password: string, meta: RequestMeta): Promise<void> {
  await proveCurrentPassword(userId, password);
  await repo.disableMfa(userId);
  await repo.deleteAllRecoveryCodes(userId);

  // Design doc §6: MFA reset revokes every session, including this one.
  await revokeEverySessionFor(userId, 'mfa_reset', meta);
  await recordAudit(authAuditEvent(AUDIT_ACTIONS.MFA_DISABLED, { entityType: 'user', entityId: userId }), buildActor(actorContext(meta), userId));
}

export interface MeResult {
  id: string;
  email: string;
  fullName: string;
  mfaEnabled: boolean;
  locale: LocaleCode | null;
}

/** A stored value that is not (or is no longer) a supported language reads as "follow the default". */
function storedLocale(value: string | null): LocaleCode | null {
  const parsed = localeCode.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export async function getMe(userId: string): Promise<MeResult> {
  const user = await repo.findUserById(userId);
  if (!user) throw new AppError('AUTH_USER_NOT_FOUND');
  return { id: user.id, email: user.email, fullName: user.fullName, mfaEnabled: user.mfaEnabled, locale: storedLocale(user.locale) };
}

// ------------------------------------------------------- own profile (T-0702)

export interface ProfileResult extends MeResult {
  phone: string | null;
}

function toProfile(user: repo.UserRow): ProfileResult {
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
export async function getProfile(userId: string): Promise<ProfileResult> {
  const user = await repo.findUserById(userId);
  if (!user) throw new AppError('AUTH_USER_NOT_FOUND');
  return toProfile(user);
}

/**
 * `PATCH /me/profile`: name, mobile number and language of the caller's own
 * account, never anyone else's (the id is the session's). The audit summary
 * lists the changed field NAMES only; a phone number never reaches the log.
 */
export async function updateProfile(userId: string, body: UpdateProfileBody, meta: RequestMeta): Promise<ProfileResult> {
  const current = await repo.findUserById(userId);
  if (!current) throw new AppError('AUTH_USER_NOT_FOUND');

  const changed: string[] = [];
  if (body.fullName !== undefined && body.fullName !== current.fullName) changed.push('fullName');
  if (body.phone !== undefined && body.phone !== current.phone) changed.push('phone');
  if (body.locale !== undefined && body.locale !== current.locale) changed.push('locale');
  if (changed.length === 0) return toProfile(current);

  const updated = await repo.updateProfile(userId, {
    ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
    ...(body.phone !== undefined ? { phone: body.phone } : {}),
    ...(body.locale !== undefined ? { locale: body.locale } : {}),
  });
  if (!updated) throw new AppError('AUTH_USER_NOT_FOUND');
  await recordAudit(
    authAuditEvent(AUDIT_ACTIONS.PROFILE_UPDATED, { entityType: 'user', entityId: userId, summary: { fields: changed } }),
    buildActor(actorContext(meta), userId),
  );
  return toProfile(updated);
}

export interface UserBasics {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  status: 'invited' | 'active' | 'suspended' | 'disabled';
}

/**
 * T-0702: name, contact and account status for a set of users, for modules that
 * list people (users). Identity data only: no hashes, secrets or sessions.
 */
export async function getUserBasics(userIds: string[]): Promise<UserBasics[]> {
  const rows = await repo.findUsersByIds([...new Set(userIds)]);
  return rows.map((row) => ({ id: row.id, email: row.email, fullName: row.fullName, phone: row.phone, status: row.status }));
}

// ------------------------------------------------ session administration
// design doc §5 — reuses `users.view` / `users.edit`, enforced by rbac.plugin
// via the route's declared `requiredPermission` (auth.routes.ts).

export interface SessionSummary {
  id: string;
  deviceLabel: string | null;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: Date;
  lastSeenAt: Date;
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
async function assertCanAdministerSessions(actorTenancy: TenancyContext, targetUserId: string): Promise<void> {
  if (actorTenancy.scopeType === 'platform') return;

  const targetAssignments = await rbacService.listMyAssignments(targetUserId);
  const inScope = targetAssignments.some(
    (assignment) => assignment.scopeType === actorTenancy.scopeType && assignment.scopeId === actorTenancy.scopeId,
  );
  if (!inScope) {
    // Same shape as "not found" rather than a distinguishing 403 — do not
    // confirm to a caller outside the scope that a session/user even exists.
    throw new AppError('AUTH_SESSION_NOT_FOUND');
  }
}

export async function listSessions(userId: string, actorTenancy: TenancyContext): Promise<SessionSummary[]> {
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

/** T-6507: the sign-ins of the people named, each between the moments given. The caller decides who may be named. */
export const listSignIns = repo.listSignIns;

export async function adminRevokeSession(
  userId: string,
  sessionId: string,
  meta: RequestMeta,
  actorUserId: string,
  actorTenancy: TenancyContext,
): Promise<void> {
  await assertCanAdministerSessions(actorTenancy, userId);
  const session = await repo.findSessionById(sessionId, userId);
  if (!session || session.userId !== userId) {
    throw new AppError('AUTH_SESSION_NOT_FOUND');
  }
  const revoked = await repo.revokeSession(sessionId, userId, 'admin');
  if (revoked) {
    await deleteSession(sessionId);
    await publishSessionRevoked(sessionId, 'admin');
    await recordAudit(
      authAuditEvent(AUDIT_ACTIONS.SESSION_REVOKED, {
        entityType: 'user_session',
        entityId: sessionId,
        summary: { reason: 'admin', targetUserId: userId },
      }),
      buildActor(actorContext(meta), actorUserId),
    );
  }
}

// ---------------------------------------------------------------- the platform's own controls (M46)

/** Signs a person out of every device. Runs after COMMIT when `client` is the request's, so a rollback signs nobody out. */
export function signOutEverywhere(client: PoolClient, userId: string, meta: RequestMeta, actorUserId: string): void {
  afterCommit(client, () => revokeEverySessionFor(userId, 'admin', meta, actorUserId));
}

/**
 * Stops or allows a person's sign-in on the whole platform; roles stay as they are. Returns false when there was nothing
 * to change. The caller has already proven platform authority over this person.
 */
export async function setSignInAllowed(client: PoolClient, userId: string, allowed: boolean, meta: RequestMeta, actorUserId: string): Promise<boolean> {
  const changed = await repo.setSignInAllowed(client, userId, allowed);
  if (changed && !allowed) signOutEverywhere(client, userId, meta, actorUserId);
  return changed;
}

/** Ends the wait after too many wrong passwords. */
export async function unlockAccount(client: PoolClient, userId: string): Promise<boolean> {
  return repo.unlockAccount(client, userId);
}
