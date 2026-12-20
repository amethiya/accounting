import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Client portal (T-1804), under `/api/v1/client-portal`, `X-Company-Id` required. Declared `company.view` (every
 * company and firm role holds it); the service computes each section only when the caller holds its keys.
 */
export declare const clientPortalRoutes: FastifyPluginAsyncZod;
