import type { FastifyReply, FastifyRequest } from 'fastify';
import type { BankingCtx } from './banking.types.js';
import * as reviewService from '../review/review.service.js';
export { companyGuard } from './banking.settlements.controller.js';
export declare const policyCtxOf: (ctx: BankingCtx) => reviewService.PolicyCtx;
/** An optional `Idempotency-Key` header and the hash of the canonicalised body (same key, other content is a mismatch). */
export declare function idempotencyOf(request: FastifyRequest): {
    key: string;
    hash: string;
} | undefined;
export declare function defaults(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function get(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `banking.create`; `post: true` also needs `banking.approve`, the direct-post gate and `confirmed: true` (D4). */
export declare function create(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `banking.edit`: replaces the whole draft at the version the caller saw; `post: true` also posts it (D4). */
export declare function update(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `banking.approve` and the direct-post gate; `confirmed: true` is enforced by the body schema. */
export declare function post(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function discard(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `banking.delete`; a posted change in a practice-controlled company is the managing firm's (D6). */
export declare function voidDocument(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `banking.edit`; changing the allocations of a posted document is a posted change (D7). */
export declare function reallocate(request: FastifyRequest, reply: FastifyReply): Promise<void>;
