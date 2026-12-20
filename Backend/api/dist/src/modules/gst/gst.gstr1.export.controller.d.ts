import type { FastifyReply, FastifyRequest } from 'fastify';
/** HTTP translation only (T-1903): the company comes from the session, never the client. */
export declare function exportGstr1(request: FastifyRequest, reply: FastifyReply): Promise<void>;
