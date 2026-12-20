import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function getRules(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function postRule(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getUqcCodes(request: FastifyRequest, reply: FastifyReply): Promise<void>;
