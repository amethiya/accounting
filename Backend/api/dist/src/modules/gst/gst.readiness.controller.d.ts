import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function getReadiness(request: FastifyRequest, reply: FastifyReply): Promise<void>;
