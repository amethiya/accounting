import type { FastifyReply, FastifyRequest } from 'fastify';
/**
 * HTTP translation only. The firm comes from the verified `X-Scope: ca_firm:<id>` (`request.tenancy`), never from the
 * client; any other scope gets a typed 403 before the query is parsed.
 */
export declare function firmGuard(request: FastifyRequest): Promise<void>;
export declare function status(request: FastifyRequest, reply: FastifyReply): Promise<void>;
