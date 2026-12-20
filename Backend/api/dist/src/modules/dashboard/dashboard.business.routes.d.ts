import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Business dashboard (T-2701), under `/api/v1/dashboard/business`. Route key `company.view` (every member holds
 * it); the per-tile report keys are applied in the service (`dashboard.access.ts`). No route takes a company id.
 */
export declare const dashboardBusinessRoutes: FastifyPluginAsyncZod;
