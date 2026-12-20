import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function getSummary(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function listCandidates(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function setDecision(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function clearDecision(request: FastifyRequest, reply: FastifyReply): Promise<void>;
