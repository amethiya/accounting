import { type LocaleCode, type UpdateProfileBody } from '@books/shared';
import type { PoolClient } from 'pg';
import type { ScopeType, TenancyContext } from '../../common/context.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
interface RequestMeta {
    userAgent: string | null;
    ipAddress: string | null;
    requestId?: string | undefined;
}
export interface LoginResult {
    accessTokenPayload: {
        sub: string;
        sid: string;
    };
    refreshToken: string;
    user: {
        id: string;
        email: string;
        fullName: string;
        mfaEnabled: boolean;
    };
    defaultScope: {
        scopeType: ScopeType;
        scopeId: string | null;
    } | null;
    permissions: PermissionKey[];
}
export declare function login(email: string, password: string, mfaCode: string | undefined, meta: RequestMeta): Promise<LoginResult>;
/**
 * T-0703: `verifyCredentials` for a user known by id. Deliberately takes no
 * transaction client (unlike the ticket's sketch): the failed-attempt counter
 * and lockout must survive the rollback of the acceptance that follows.
 */
export declare function verifyCredentialsForUser(userId: string, password: string, mfaCode: string | undefined, meta: RequestMeta): Promise<void>;
export interface StartedSession {
    /**
     * Everything that must happen AFTER the session row is durable: the Redis
     * registry entry, notifying the superseded sessions, the audit trail and
     * the login result. Call it once, after the transaction that holds the row has committed.
     */
    finish(options?: {
        scope?: {
            scopeType: ScopeType;
            scopeId: string | null;
        };
    }): Promise<LoginResult>;
}
/**
 * The supersede-and-issue path of a sign-in (design doc §3.3), shared by login
 * and invitation acceptance. Without `client` the session row is written in its
 * own transaction; with one, on that client, and the caller commits before `finish()`.
 */
export declare function startSession(user: {
    id: string;
    email: string;
    fullName: string;
    mfaEnabled: boolean;
}, meta: RequestMeta, client?: PoolClient): Promise<StartedSession>;
/**
 * T-0703: the user for `email`, creating an `invited` one when none exists
 * (never modifying an existing user), on the invitation request's transaction.
 */
export declare function ensureInvitedUser(client: PoolClient, input: {
    email: string;
    fullName: string;
    phone: string;
    locale: string | null;
}): Promise<{
    id: string;
    created: boolean;
}>;
/** T-0703: sets the first password of an invited account and activates it, on the caller's transaction. False when the account already has one. */
export declare function setInitialPassword(client: PoolClient, userId: string, password: string, fullName: string | null): Promise<boolean>;
export interface InvitedAccountState {
    /** False for an account created by an invitation that has not set a password yet. */
    hasPassword: boolean;
    mfaEnabled: boolean;
    status: 'invited' | 'active' | 'suspended' | 'disabled';
    fullName: string;
    email: string;
}
/** T-0703: what the invitation pages need to know about the invited account. Identity only: no hash, no secret. */
export declare function getInvitedAccountState(userId: string): Promise<InvitedAccountState | null>;
export interface RefreshResult {
    accessTokenPayload: {
        sub: string;
        sid: string;
    };
    refreshToken: string;
}
/** The slice of a Fastify logger the refresh path needs (never given a token or hash). */
export interface RefreshLogger {
    info(obj: Record<string, unknown>, msg: string): void;
}
export declare function refresh(presentedToken: string, log: RefreshLogger): Promise<RefreshResult>;
export declare function logout(sessionId: string, userId: string, meta: RequestMeta): Promise<void>;
export declare function changePassword(userId: string, currentPassword: string, newPassword: string, meta: RequestMeta): Promise<void>;
export interface MfaEnrollResult {
    otpauthUrl: string;
    secret: string;
}
/** Generates a new TOTP secret and stores it encrypted, but does NOT enable MFA yet — verify() does that. */
export declare function enrollMfa(userId: string, email: string): Promise<MfaEnrollResult>;
export declare function verifyMfaEnrollment(userId: string, code: string, meta: RequestMeta): Promise<string[]>;
export declare function disableMfa(userId: string, password: string, meta: RequestMeta): Promise<void>;
export interface MeResult {
    id: string;
    email: string;
    fullName: string;
    mfaEnabled: boolean;
    locale: LocaleCode | null;
}
export declare function getMe(userId: string): Promise<MeResult>;
export interface ProfileResult extends MeResult {
    phone: string | null;
}
/** `GET /me/profile`. */
export declare function getProfile(userId: string): Promise<ProfileResult>;
/**
 * `PATCH /me/profile`: name, mobile number and language of the caller's own
 * account, never anyone else's (the id is the session's). The audit summary
 * lists the changed field NAMES only; a phone number never reaches the log.
 */
export declare function updateProfile(userId: string, body: UpdateProfileBody, meta: RequestMeta): Promise<ProfileResult>;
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
export declare function getUserBasics(userIds: string[]): Promise<UserBasics[]>;
export interface SessionSummary {
    id: string;
    deviceLabel: string | null;
    userAgent: string | null;
    ipAddress: string | null;
    createdAt: Date;
    lastSeenAt: Date;
}
export declare function listSessions(userId: string, actorTenancy: TenancyContext): Promise<SessionSummary[]>;
export declare function adminRevokeSession(userId: string, sessionId: string, meta: RequestMeta, actorUserId: string, actorTenancy: TenancyContext): Promise<void>;
export {};
