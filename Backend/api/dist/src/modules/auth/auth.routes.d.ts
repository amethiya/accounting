import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Registered by app.ts under `${API_PREFIX}` (T-0204). `/auth/login` and
 * `/auth/refresh` are the only genuinely public routes — nothing else here
 * is reachable without a valid access token (see `selfService` and
 * `requiredPermission` on each route, and common/context.ts's doc comment on
 * why `selfService` exists).
 */
export declare const authRoutes: FastifyPluginAsyncZod;
