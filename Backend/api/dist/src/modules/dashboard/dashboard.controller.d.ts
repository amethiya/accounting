import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function companyGuard(request: FastifyRequest): Promise<void>;
export declare function getBusinessSummary(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getBusinessTrends(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getBusinessTop(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getBusinessAlerts(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getBusinessGst(request: FastifyRequest, reply: FastifyReply): Promise<void>;
