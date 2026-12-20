import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Registered by app.ts under `${API_PREFIX}` directly (no extra `/rbac`
 * segment) — every path below is its full route, e.g.
 * `${API_PREFIX}/users/:userId/effective-permissions`. Every route here
 * declares a `requiredPermission`; rbac.plugin.ts denies anything that
 * doesn't (HANDOFF §5.4). None of these routes are public.
 */
export declare const rbacRoutes: FastifyPluginAsyncZod;
