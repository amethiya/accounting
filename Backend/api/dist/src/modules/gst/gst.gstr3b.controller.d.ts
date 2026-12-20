import type { FastifyReply, FastifyRequest } from 'fastify';
/** HTTP translation only (T-1907): the company comes from the session, never the client. */
export declare function getGstr3b(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function exportGstr3b(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function printGstr3b(request: FastifyRequest, reply: FastifyReply): Promise<void>;
