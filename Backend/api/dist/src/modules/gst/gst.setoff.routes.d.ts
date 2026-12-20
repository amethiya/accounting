import type { FastifyPluginAsyncZod } from '../../common/http.js';
/** T-1909: draft set-off journal and tax payment voucher from the GSTR-3B working. `requiredPermission` is literal; the service also checks `accounting.create`. */
export declare const gstSetoffRoutes: FastifyPluginAsyncZod;
