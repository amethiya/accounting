import { Redis } from 'ioredis';
export interface SessionRegistryEntry {
    userId: string;
    /**
     * Not part of the design doc's literal registry example (`{ userId, issuedAt,
     * deviceLabel }`) — added so auth.plugin.ts can populate `AuthContext.email`
     * (common/context.ts) from the one Redis read it already does per request,
     * instead of an extra DB round trip just to fetch the user's email.
     */
    email: string;
    issuedAt: string;
    deviceLabel: string | null;
}
export type SessionEvent = {
    type: 'session.revoked';
    sid: string;
    reason: string;
    at: string;
};
/** Commands (GET/SET/DEL) for the session registry and the MFA replay guard. */
export declare const sessionRedis: Redis;
/**
 * One Redis subscriber per process (design doc §4.1). Safe to call more than
 * once — later calls register another handler rather than opening a second
 * connection.
 */
export declare function subscribeSessionEvents(handler: (event: SessionEvent) => void): void;
/**
 * Removes a handler registered by `subscribeSessionEvents`. Every SSE
 * connection (auth.routes.ts's `GET /events`) registers its own handler and
 * must call this on disconnect — otherwise the `handlers` array would grow
 * without bound across a long-running process's connect/disconnect cycles.
 */
export declare function unsubscribeSessionEvents(handler: (event: SessionEvent) => void): void;
/** Registers a live session. TTL matches the refresh token lifetime (design doc §3.1). */
export declare function registerSession(sid: string, entry: SessionRegistryEntry): Promise<void>;
/**
 * Presence check for auth.plugin.ts. Returns the registered entry when the
 * session is live, or `null` when it is not. A Redis error is NOT caught here
 * — it propagates to the caller, which must fail closed (design doc §3.2:
 * "an auth check that cannot be performed is never assumed to pass").
 */
export declare function getSessionEntry(sid: string): Promise<SessionRegistryEntry | null>;
export declare function deleteSession(sid: string): Promise<void>;
export declare function publishSessionRevoked(sid: string, reason: string): Promise<void>;
/**
 * MFA replay guard. A TOTP code stays valid for its whole time-step window
 * (~30s, plus otplib's clock-skew allowance), so a bare `authenticator.verify`
 * check alone would accept the same code twice. Marks a code consumed for
 * longer than that window; a second submission within it is rejected.
 *
 * Returns `true` on first use (accept), `false` if already consumed (reject
 * as a replay). The code is hashed before it touches Redis — it is a secret
 * value and must never appear anywhere in the clear (HANDOFF security bar).
 */
export declare function consumeMfaCode(userId: string, code: string): Promise<boolean>;
