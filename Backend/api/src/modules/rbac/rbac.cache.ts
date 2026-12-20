import { Redis } from 'ioredis';

import type { ScopeType } from '../../common/context.js';
import { env } from '../../config/env.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';

/**
 * Redis-backed cache for effective permission sets (HANDOFF §5.4, T-0203).
 * Keyed `perms:{userId}:{scopeType}:{scopeId}` — `scopeId` is the literal
 * string `null` for platform scope, which has no scope id.
 *
 * Invalidation is immediate and explicit — see `invalidateCacheKey` and its
 * callers in rbac.service.ts, which delete the exact keys a change affects
 * the moment it happens. The TTL below is only a backstop against a missed
 * invalidation; it is never the primary mechanism (per the ticket).
 *
 * A dedicated client rather than a shared one: this cache must degrade
 * gracefully (fall through to Postgres) the instant Redis is slow or down,
 * so it is tuned to fail fast rather than retry — unlike jobs/queues.ts,
 * which intentionally retries forever for BullMQ's blocking commands.
 */

const CACHE_PREFIX = 'perms';
const CACHE_TTL_SECONDS = 5 * 60;

export const rbacRedis = new Redis(env.REDIS_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  retryStrategy: () => null,
});

rbacRedis.on('error', (err) => {
  // Redis being unreachable must never fail a request — every call site
  // below already treats a failure as a cache miss / no-op.
  console.error('Redis connection error (rbac cache):', err.message);
});

export function buildCacheKey(userId: string, scopeType: ScopeType, scopeId: string | null): string {
  return `${CACHE_PREFIX}:${userId}:${scopeType}:${scopeId ?? 'null'}`;
}

export async function readEffectivePermissionsCache(key: string): Promise<PermissionKey[] | null> {
  try {
    const raw = await rbacRedis.get(key);
    if (raw === null) return null;
    return JSON.parse(raw) as PermissionKey[];
  } catch {
    // Unreachable Redis or a corrupt entry: treat as a miss, resolve from Postgres instead.
    return null;
  }
}

export async function writeEffectivePermissionsCache(key: string, keys: PermissionKey[]): Promise<void> {
  try {
    await rbacRedis.set(key, JSON.stringify(keys), 'EX', CACHE_TTL_SECONDS);
  } catch {
    // Best-effort — a failed write must not fail the request that computed the value.
  }
}

export async function invalidateCacheKey(key: string): Promise<void> {
  try {
    await rbacRedis.del(key);
  } catch {
    // Best-effort; the TTL above is the backstop if this genuinely fails.
  }
}

/**
 * Deletes every cached scope key for a user (`perms:{userId}:*`). Required
 * whenever a platform-scoped assignment or role changes: `reachableScopeCondition`
 * (rbac.repository.ts) makes a platform-scoped grant contribute permissions to
 * every scope a user might query under, so invalidating only the platform key
 * (`perms:{userId}:platform:null`) leaves every other cached scope key
 * (`perms:{userId}:company:*`, `perms:{userId}:partner:*`, ...) stale for up to
 * `CACHE_TTL_SECONDS`. SCAN is used instead of KEYS to avoid blocking the
 * Redis event loop; best-effort like every other cache write here — a
 * failure here falls back on the TTL backstop, never fails the request.
 */
export async function invalidateAllCacheForUser(userId: string): Promise<void> {
  try {
    const pattern = `${CACHE_PREFIX}:${userId}:*`;
    const keys: string[] = [];
    let cursor = '0';
    do {
      const [nextCursor, found] = await rbacRedis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
      cursor = nextCursor;
      keys.push(...found);
    } while (cursor !== '0');
    if (keys.length > 0) {
      await rbacRedis.del(...keys);
    }
  } catch {
    // Best-effort; the TTL above is the backstop if this genuinely fails.
  }
}
