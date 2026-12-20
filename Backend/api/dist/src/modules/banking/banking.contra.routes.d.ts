import './banking.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Banking sub-plugin for contra entries (T-1604), full `/banking/contras...` paths. Static `contras` wins over the
 * `/banking/:type` document routes, which only accept receipts and payments. Every `requiredPermission` is written
 * out literally at the call site; `POST/PUT` with `post: true` also check `banking.approve` in the controller. No
 * route takes a company id from the client. A contra has no allocations: that path is a 404.
 */
export declare const bankingContraRoutes: FastifyPluginAsyncZod;
