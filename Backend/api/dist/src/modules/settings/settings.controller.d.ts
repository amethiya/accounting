import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function companyGuard(request: FastifyRequest): Promise<void>;
export declare function getSettings(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getDocumentDefaults(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function putGeneral(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function putDocumentDefaults(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function putPrint(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function putReviewPolicy(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function putFeatures(request: FastifyRequest, reply: FastifyReply): Promise<void>;
