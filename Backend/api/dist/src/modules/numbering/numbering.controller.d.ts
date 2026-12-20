import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function companyGuard(request: FastifyRequest): Promise<void>;
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function putTemplate(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function putYearSeries(request: FastifyRequest, reply: FastifyReply): Promise<void>;
