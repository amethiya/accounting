import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Report export and print (T-1702 D9), under `/api/v1/reports`. Two route families because route keys are
 * literal: `/reports/:key/...` declares `reports.*` and refuses stock keys, `/reports/stock/:key/...` declares
 * `inventory.*` and accepts stock keys only. The controller enforces the rest of the access row (T-1701 D3).
 */
export declare const reportsExportRoutes: FastifyPluginAsyncZod;
