import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function companyGuard(request: FastifyRequest): Promise<void>;
export declare function createItem(request: FastifyRequest, reply: FastifyReply): Promise<never>;
export declare function updateItem(request: FastifyRequest, reply: FastifyReply): Promise<never>;
