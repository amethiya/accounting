import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function defaults(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function openInvoices(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function get(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function create(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function update(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function discard(request: FastifyRequest, reply: FastifyReply): Promise<void>;
