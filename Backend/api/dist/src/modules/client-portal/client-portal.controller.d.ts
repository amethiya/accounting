import type { FastifyReply, FastifyRequest } from 'fastify';
/**
 * HTTP translation only (HANDOFF section 3.1). The company comes from the session (`request.tenancy`), never from the
 * client; a caller with no company gets a typed 403 before anything runs.
 */
export declare function companyGuard(request: FastifyRequest): Promise<void>;
export declare function home(request: FastifyRequest, reply: FastifyReply): Promise<void>;
