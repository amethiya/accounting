import type { FastifyReply, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';
import { type AuthContext, type TenancyContext } from '../../common/context.js';
/**
 * HTTP translation only (HANDOFF §3.1). Business rules live in
 * `accounting.service.ts` (the engine) and `accounting.reports.service.ts`
 * (the read side). The two decisions made here are permission decisions the
 * route's single `requiredPermission` cannot express (T-0802 D2, Q-ACC-20 A).
 * `requireCompanyScope` is a copy of the masters controller's, deliberately not
 * imported from it.
 */
export interface RequestCtx {
    pg: PoolClient;
    auth: AuthContext;
    tenancy: TenancyContext;
    companyId: string;
}
/** The company guard: a platform caller with no `X-Company-Id` must never reach a voucher query. */
export declare function requireCompanyScope(request: FastifyRequest): RequestCtx;
export declare function companyGuard(request: FastifyRequest): Promise<void>;
export declare function listVouchers(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getVoucher(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getHistory(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `accounting.create`; `post: true` also needs `accounting.approve` (D2). Draft or post, both idempotent. */
export declare function createVoucher(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/**
 * `accounting.edit` for a draft; editing a POSTED voucher also needs
 * `accounting.approve` (Q-ACC-20 A). The status is read first, in the same
 * transaction, only to choose the permission and the engine call.
 */
export declare function updateVoucher(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function postDraft(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function discardDraft(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function voidVoucher(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function reverseVoucher(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function listFinancialYears(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getSettings(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function setBooksStart(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** The route is the only guard on `locked_through` (no DB guard): `accounting.approve`, both directions. */
export declare function setPeriodLock(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getDayBook(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getLedgerStatement(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getLedgerBalances(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getTrialBalance(request: FastifyRequest, reply: FastifyReply): Promise<void>;
