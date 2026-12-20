import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * T-0601 WP-B — engagements, staff assignment and the client's access screen
 * (endpoints 6–14). Registered from app.ts alongside `tenancyRoutes`. The
 * permission key is necessary, never sufficient: `tenancy.engagements.service`
 * checks the acting scope against `:firmId` (firm routes) or requires the
 * client side (`via` company/platform) for the access routes.
 */
export declare const tenancyEngagementRoutes: FastifyPluginAsyncZod;
