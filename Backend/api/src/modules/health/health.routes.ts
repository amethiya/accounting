import { getHealthHandler } from './health.controller.js';
import { healthResponseSchema } from './health.schema.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * GET /api/v1/health — deliberately PUBLIC, no auth and no permission check.
 * Uptime monitors and both frontends' "is the API up" probe need to hit this
 * with nothing set up yet.
 * TODO(rbac): none by design — this route stays public even after Phase 2's
 * fail-closed audit lands. Every other module's routes.ts needs a real
 * `requiredPermission` marker instead.
 */
export const healthRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/health',
    {
      // Phase 2 wired up auth.plugin/rbac.plugin's fail-closed enforcement
      // (HANDOFF §5.4): a route with no `config.public`/`selfService`/
      // `requiredPermission` is now denied, not merely "unchecked". This was
      // previously true only in the comment above; `public: true` makes it
      // true in the code too — found by actually starting the server and
      // hitting this route, not by reading the comment and assuming it held.
      config: { public: true },
      schema: {
        tags: ['health'],
        response: { 200: healthResponseSchema },
      },
    },
    getHealthHandler,
  );
};
