import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function markPresented(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function previewBounce(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function bounce(request: FastifyRequest, reply: FastifyReply): Promise<void>;
