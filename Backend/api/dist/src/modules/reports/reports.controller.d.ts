import type { ReportKey } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ReportCaller, ReportCtx } from './reports.types.js';
import { type AuthContext, type TenancyContext } from '../../common/context.js';
/**
 * HTTP translation only. The caller's permissions are resolved against the ADMITTING assignment (T-0601 D4),
 * fail-closed. No route takes a company id from the client: it comes from the verified tenancy context.
 */
export declare function scoped(request: FastifyRequest): {
    auth: AuthContext;
    tenancy: TenancyContext;
    ctx: ReportCtx;
};
export declare function callerOf(auth: AuthContext, tenancy: TenancyContext): Promise<ReportCaller>;
export declare function companyGuard(request: FastifyRequest): Promise<void>;
export declare function getCatalog(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function putFavourite(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function deleteFavourite(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `GET /reports/<key>`: the query was validated by the route's Zod schema; access is checked in the service. */
export declare function makeRunHandler(key: ReportKey): (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
