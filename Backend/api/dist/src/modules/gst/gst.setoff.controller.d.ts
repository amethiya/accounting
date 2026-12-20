import type { FastifyReply, FastifyRequest } from 'fastify';
/** HTTP translation only (T-1909): the company comes from the session, the permission set from the caller. */
export declare function createVoucher(request: FastifyRequest, reply: FastifyReply): Promise<void>;
