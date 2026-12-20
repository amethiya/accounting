import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function accounts(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function workspace(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function brs(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function autoMatchPreview(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `banking.create`; `post: true` also needs `banking.approve`, the direct-post gate and `confirmed: true` (T-1603 D4). */
export declare function entryFromLine(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function autoMatchConfirm(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function createMatch(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function undoMatch(request: FastifyRequest, reply: FastifyReply): Promise<void>;
