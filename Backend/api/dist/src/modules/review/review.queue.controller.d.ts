import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function firmGuard(request: FastifyRequest): Promise<void>;
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function summary(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function clients(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getSettings(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function putSettings(request: FastifyRequest, reply: FastifyReply): Promise<void>;
