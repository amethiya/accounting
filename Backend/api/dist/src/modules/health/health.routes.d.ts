import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * GET /api/v1/health — deliberately PUBLIC, no auth and no permission check.
 * Uptime monitors and both frontends' "is the API up" probe need to hit this
 * with nothing set up yet.
 * TODO(rbac): none by design — this route stays public even after Phase 2's
 * fail-closed audit lands. Every other module's routes.ts needs a real
 * `requiredPermission` marker instead.
 */
export declare const healthRoutes: FastifyPluginAsyncZod;
