import { Redis } from 'ioredis';
import type { ScopeType } from '../../common/context.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
export declare const rbacRedis: Redis;
export declare function buildCacheKey(userId: string, scopeType: ScopeType, scopeId: string | null): string;
export declare function readEffectivePermissionsCache(key: string): Promise<PermissionKey[] | null>;
export declare function writeEffectivePermissionsCache(key: string, keys: PermissionKey[]): Promise<void>;
export declare function invalidateCacheKey(key: string): Promise<void>;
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
export declare function invalidateAllCacheForUser(userId: string): Promise<void>;
