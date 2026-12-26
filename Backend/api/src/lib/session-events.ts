import { Redis } from 'ioredis';

import { hashToken, REFRESH_TOKEN_TTL_SECONDS } from './tokens.js';
import { env } from '../config/env.js';

/**
 * The Redis half of single-active-session (docs/security/single-active-session.md §3-4):
 * the `session:{sid}` registry that makes revocation instant, the `session-events`
 * pub/sub channel that pushes revocation to an open SSE connection, and an MFA
 * replay guard that shares the same connection.
 *
 * Deliberately its own client, not `jobs/queues.ts`'s `redisConnection` — that
 * connection is configured to retry forever, which is right for a BullMQ worker
 * but wrong here: a request-path check must fail closed the moment Redis is
 * unreachable, not hang waiting for a retry.
 */

/** The lock window starts again with each of the first tries, as it does for a real account. */
const UNKNOWN_LOGIN_RENEWS = 5;

const SESSION_EVENTS_CHANNEL = 'session-events';

const sessionKey = (sid: string): string => `session:${sid}`;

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

function redisErrorLogger(label: string) {
  return (err: Error): void => {
    // Expected in local dev when Redis is down; never crash the process over
    // it — every call site that needs the connection to be up already fails
    // closed on its own (enableOfflineQueue: false below).
    console.error(`Redis connection error (${label}):`, err.message);
  };
}

/** Commands (GET/SET/DEL) for the session registry and the MFA replay guard. */
export const sessionRedis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false,
  retryStrategy: (times) => Math.min(times * 200, 2000),
});
sessionRedis.on('error', redisErrorLogger('session registry'));

// A separate connection for PUBLISH: an ioredis client that has SUBSCRIBEd
// cannot issue other commands, so publishing needs a connection of its own.
const publisher = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false,
  retryStrategy: (times) => Math.min(times * 200, 2000),
});
publisher.on('error', redisErrorLogger('session publisher'));

let subscriber: Redis | undefined;
const handlers: Array<(event: SessionEvent) => void> = [];

/**
 * One Redis subscriber per process (design doc §4.1). Safe to call more than
 * once — later calls register another handler rather than opening a second
 * connection.
 */
export function subscribeSessionEvents(handler: (event: SessionEvent) => void): void {
  handlers.push(handler);
  if (subscriber) return;

  subscriber = new Redis(env.REDIS_URL, {
    retryStrategy: (times) => Math.min(times * 200, 2000),
  });
  subscriber.on('error', redisErrorLogger('session subscriber'));
  subscriber.on('message', (_channel: string, message: string) => {
    let event: SessionEvent;
    try {
      event = JSON.parse(message) as SessionEvent;
    } catch {
      return;
    }
    for (const h of handlers) h(event);
  });
  subscriber.subscribe(SESSION_EVENTS_CHANNEL).catch((err: Error) => {
    console.error('Failed to subscribe to session-events channel:', err.message);
  });
}

/**
 * Removes a handler registered by `subscribeSessionEvents`. Every SSE
 * connection (auth.routes.ts's `GET /events`) registers its own handler and
 * must call this on disconnect — otherwise the `handlers` array would grow
 * without bound across a long-running process's connect/disconnect cycles.
 */
export function unsubscribeSessionEvents(handler: (event: SessionEvent) => void): void {
  const index = handlers.indexOf(handler);
  if (index !== -1) handlers.splice(index, 1);
}

/** Registers a live session. TTL matches the refresh token lifetime (design doc §3.1). */
export async function registerSession(sid: string, entry: SessionRegistryEntry): Promise<void> {
  await sessionRedis.set(sessionKey(sid), JSON.stringify(entry), 'EX', REFRESH_TOKEN_TTL_SECONDS);
}

/** `registerSession` for a session that is still registered. False, writing nothing, when it has been removed meanwhile. */
export async function renewSession(sid: string, entry: SessionRegistryEntry): Promise<boolean> {
  return (await sessionRedis.set(sessionKey(sid), JSON.stringify(entry), 'EX', REFRESH_TOKEN_TTL_SECONDS, 'XX')) === 'OK';
}

/**
 * Presence check for auth.plugin.ts. Returns the registered entry when the
 * session is live, or `null` when it is not. A Redis error is NOT caught here
 * — it propagates to the caller, which must fail closed (design doc §3.2:
 * "an auth check that cannot be performed is never assumed to pass").
 */
export async function getSessionEntry(sid: string): Promise<SessionRegistryEntry | null> {
  const value = await sessionRedis.get(sessionKey(sid));
  if (value === null) return null;
  try {
    return JSON.parse(value) as SessionRegistryEntry;
  } catch {
    return null;
  }
}

export async function deleteSession(sid: string): Promise<void> {
  await sessionRedis.del(sessionKey(sid));
}

export async function publishSessionRevoked(sid: string, reason: string): Promise<void> {
  const event: SessionEvent = { type: 'session.revoked', sid, reason, at: new Date().toISOString() };
  await publisher.publish(SESSION_EVENTS_CHANNEL, JSON.stringify(event));
}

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
export async function consumeMfaCode(userId: string, code: string): Promise<boolean> {
  const key = `mfa-used:${userId}:${hashToken(code)}`;
  const result = await sessionRedis.set(key, '1', 'EX', 90, 'NX');
  return result === 'OK';
}

/** How many sign-ins were tried lately for an email that has no account. The email is stored only as a hash. */
export async function countUnknownLogin(email: string, windowSeconds: number): Promise<number> {
  const key = `unknown-login:${hashToken(email.toLowerCase())}`;
  const count = await sessionRedis.incr(key);
  if (count <= UNKNOWN_LOGIN_RENEWS) await sessionRedis.expire(key, windowSeconds);
  return count;
}

// ------------------------------------------------------------ audit password (T-6506)

const auditTriesKey = (companyId: string): string => `audit-password:${companyId}`;

/** Counts one try of a company's audit password. Kept outside the database, so a refused request still counts. */
export async function countAuditPasswordTry(companyId: string, windowSeconds: number): Promise<number> {
  const count = await sessionRedis.incr(auditTriesKey(companyId));
  if (count === 1) await sessionRedis.expire(auditTriesKey(companyId), windowSeconds);
  return count;
}

export async function clearAuditPasswordTries(companyId: string): Promise<void> {
  await sessionRedis.del(auditTriesKey(companyId));
}

// ------------------------------------------------------------ password reset

const resetKey = (token: string): string => `password-reset:${hashToken(token)}`;
const resetUserKey = (userId: string): string => `password-reset-user:${userId}`;

/** How many reset links were made for an account in the last `windowSeconds`. */
export async function countPasswordResets(userId: string, windowSeconds: number): Promise<number> {
  const key = `password-reset-count:${userId}`;
  const count = await sessionRedis.incr(key);
  if (count === 1) await sessionRedis.expire(key, windowSeconds);
  return count;
}

/** Remembers a reset link, by the hash of its token. A newer link replaces an older one. */
export async function savePasswordReset(userId: string, token: string, ttlSeconds: number): Promise<void> {
  const older = await sessionRedis.set(resetUserKey(userId), resetKey(token), 'EX', ttlSeconds, 'GET');
  if (older) await sessionRedis.del(older);
  await sessionRedis.set(resetKey(token), userId, 'EX', ttlSeconds);
}

/** The account a reset link is for, using the link up. Null when it is unknown, used or too old. */
export async function takePasswordReset(token: string): Promise<string | null> {
  return sessionRedis.getdel(resetKey(token));
}

/** Drops the open reset link of an account, for when its password changes another way. */
export async function dropPasswordReset(userId: string): Promise<void> {
  const open = await sessionRedis.getdel(resetUserKey(userId));
  if (open) await sessionRedis.del(open);
}
