import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Practice dashboard (T-2703), `GET /api/v1/practice/dashboard`, `X-Scope: ca_firm:<id>` required. Route key `company.view`
 * (the review queue's); the requests section additionally needs `tasks.view` (checked in the service, else `null`).
 */
export declare const dashboardPracticeRoutes: FastifyPluginAsyncZod;
