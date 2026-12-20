import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function companyGuard(request: FastifyRequest): Promise<void>;
export declare function listTransfers(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getTransfer(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `inventory.create`; `post: true` also needs `inventory.approve` and passes the direct-post gate (D5). */
export declare function createTransfer(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function updateTransfer(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function postTransfer(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function discardTransfer(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function voidTransfer(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function listAdjustments(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getAdjustment(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function createAdjustment(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function updateAdjustment(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function postAdjustment(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function discardAdjustment(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function voidAdjustment(request: FastifyRequest, reply: FastifyReply): Promise<void>;
