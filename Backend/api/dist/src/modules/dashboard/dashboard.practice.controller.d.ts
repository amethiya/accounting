import type { FastifyReply, FastifyRequest } from 'fastify';
/** HTTP translation only. The firm comes from the verified `X-Scope: ca_firm:<id>`, never from the client. */
export declare function firmGuard(request: FastifyRequest): Promise<void>;
export declare function getPracticeDashboard(request: FastifyRequest, reply: FastifyReply): Promise<void>;
