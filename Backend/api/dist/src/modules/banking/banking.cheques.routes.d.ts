import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Banking sub-plugin for the cheque register (T-1606), full `/banking/cheques...` paths. Static `cheques` wins over the
 * `/banking/:type` document routes, which only accept receipts and payments. Every `requiredPermission` is written out
 * literally. No route takes a company id from the client.
 */
export declare const bankingChequesRoutes: FastifyPluginAsyncZod;
