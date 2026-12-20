import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Purchase attachments (T-1406), type-agnostic under `/purchase/documents/:id/attachments`. Every
 * `requiredPermission` is written literally at the call site (a route without one denies). The
 * company comes from the caller's session; `purchase.approve` for removing someone else's file is
 * checked in the service. The upload is multipart with a 10 MB limit enforced while streaming.
 */
export declare const purchaseAttachmentsRoutes: FastifyPluginAsyncZod;
