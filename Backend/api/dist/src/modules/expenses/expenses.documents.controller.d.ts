import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ExpensesCtx } from './expenses.types.js';
/** Pre-validation shared by every expenses route: a company scope is required. */
export declare function companyGuard(request: FastifyRequest): Promise<void>;
/** The review engine's context, which resolves permissions against the ADMITTING assignment (T-0601 D4). */
export declare function expensesCtxOf(request: FastifyRequest): Promise<ExpensesCtx>;
export declare function defaults(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function get(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `expenses.create`; `post: true` also needs `expenses.approve`, the direct-post gate (D5) and `confirmed: true`. */
export declare function create(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `expenses.edit`: replaces every line of a draft at the version the caller saw. */
export declare function update(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `expenses.approve`, the direct-post gate and `confirmed: true` (REVIEW_NOT_CONFIRMED otherwise, T-4206 D4). */
export declare function post(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function discard(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `expenses.delete`; a posted change in a practice-controlled company is the managing firm's (D7). */
export declare function voidExpense(request: FastifyRequest, reply: FastifyReply): Promise<void>;
