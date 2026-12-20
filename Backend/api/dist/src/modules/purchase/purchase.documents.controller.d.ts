import type { FastifyReply, FastifyRequest } from 'fastify';
import type { PurchaseCtx, PurchaseTypeSpec } from './purchase.types.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import * as reviewService from '../review/review.service.js';
/**
 * T-1402 D1: HTTP translation for purchase documents. The decisions taken here are the ones a
 * route's single `requiredPermission` cannot express (the second key for `post: true`, the
 * review gates, the idempotency key); the rules live in the services.
 * `makePurchaseDocumentController` builds the handlers every type shares (list, detail, update,
 * discard); T-1404 and T-1405 call it for their types and add their own create and issue handlers.
 */
/** Pre-validation shared by every purchase route: a company scope is required. */
export declare function companyGuard(request: FastifyRequest): Promise<void>;
/** The review engine's context, which resolves permissions against the ADMITTING assignment (T-0601 D4). */
export declare function purchaseCtxOf(request: FastifyRequest): Promise<PurchaseCtx>;
export declare const policyCtxOf: (ctx: PurchaseCtx) => reviewService.PolicyCtx;
/** A second key on top of the route's own; fail-closed (a missing key denies). */
export declare function requireKey(ctx: PurchaseCtx, key: PermissionKey): void;
/** An optional `Idempotency-Key` header and the hash of the canonicalised body (same key, other content is a mismatch). */
export declare function idempotencyOf(request: FastifyRequest): {
    key: string;
    hash: string;
} | undefined;
export declare function makePurchaseDocumentController(spec: PurchaseTypeSpec): {
    list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    get(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    /** `purchase.edit`: replaces every line of a draft at the version the caller saw. */
    update(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    discard(request: FastifyRequest, reply: FastifyReply): Promise<void>;
};
