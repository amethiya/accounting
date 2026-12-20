import type { AllocationTargetType } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { BankingCtx } from './banking.types.js';
/** T-1602: HTTP translation for open items and settlement reads. Rules live in the service; no business logic here. */
/** Pre-validation shared by every banking route: a company scope is required. */
export declare function companyGuard(request: FastifyRequest): Promise<void>;
/** The review engine's context (company from the caller's session, never from the client), as the other modules build it. */
export declare function bankingCtxOf(request: FastifyRequest): Promise<BankingCtx>;
export declare function openItems(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** One handler per target type; the route's `requiredPermission` (the target module's view key) is the gate. */
export declare function settlementsFor(targetType: AllocationTargetType): (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
