import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Files on a client request (T-1802), under `/api/v1/client-requests/:id/files`, `X-Company-Id` required. Keys are the
 * existing `tasks.*` ones, written literally at each call site (a route without one denies): `tasks.edit` to upload
 * or remove, `tasks.view` to list or download. Side, state, ownership and visibility rules are in the service.
 */
export declare const clientRequestFilesRoutes: FastifyPluginAsyncZod;
