import type { FastifyReply, FastifyRequest } from 'fastify';
/** HTTP translation only (T-1712). The company comes from the verified tenancy context, never the client. */
export declare function preview(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function send(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function get(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getTemplate(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function putTemplate(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function resetTemplate(request: FastifyRequest, reply: FastifyReply): Promise<void>;
