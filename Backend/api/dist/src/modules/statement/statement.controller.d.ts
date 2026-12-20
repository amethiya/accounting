import type { FastifyReply, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';
import type { Actor } from './statement.types.js';
import { type AuthContext, type TenancyContext } from '../../common/context.js';
/**
 * HTTP translation only (HANDOFF §3.1). Every business rule lives in
 * `statement.service.ts`. `requireCompanyScope` and `actorFrom` are copies of
 * the masters controller's pair, deliberately not imported from it.
 */
export interface RequestCtx {
    pg: PoolClient;
    auth: AuthContext;
    tenancy: TenancyContext;
    companyId: string;
}
/**
 * The company guard — a platform-scoped caller with no `X-Company-Id` must
 * never reach a statement query through `app_is_platform_scope()`. Wired as a
 * `preValidation` hook on every route (so a malformed body or multipart from
 * a company-less caller still gets `403 COMPANY_REQUIRED`, never `400`) and
 * called again by every handler to obtain the typed context.
 */
export declare function requireCompanyScope(request: FastifyRequest): RequestCtx;
export declare function actorFrom(request: FastifyRequest): Actor;
export declare function companyGuard(request: FastifyRequest): Promise<void>;
/**
 * `POST /statement/uploads`. Text fields must come BEFORE the file part; the
 * file is streamed straight into the service, never buffered here.
 */
export declare function uploadStatement(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function listUploads(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getUpload(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function submitMapping(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function retryUpload(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function discardUpload(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getSummary(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function listTxns(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getTxn(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function assignTxns(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function unassignTxns(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function updateTxn(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function clearDuplicate(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function listParties(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getParty(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function createParty(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function updateParty(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function createMastersParty(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function mergeParty(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function settleLedger(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function exportParty(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function exportAllParties(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function previewPost(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function postTxns(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function unpostTxns(request: FastifyRequest, reply: FastifyReply): Promise<void>;
