import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * T-2301: brand management under /branding/brands. Permission keys `branding.*`; platform-only actions are enforced
 * in the service (a partner admin gets TENANCY_SCOPE_FORBIDDEN), and the RLS update policy limits partner scope to its own row.
 */
export declare const brandingRoutes: FastifyPluginAsyncZod;
