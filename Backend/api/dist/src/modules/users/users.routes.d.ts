import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * T-0702 — company users and firm staff (endpoints 1-11). The permission key is
 * necessary, never sufficient: `users.members.service` resolves the scope (the
 * client side for companies, the firm reach rule for firms) and rbac runs
 * T-0701's containment on every role change. `/me/profile` lives in auth.
 *
 * The company and firm families share handlers; only the params and the
 * response schema (firm members add `firmWide`) differ.
 */
export declare const usersRoutes: FastifyPluginAsyncZod;
