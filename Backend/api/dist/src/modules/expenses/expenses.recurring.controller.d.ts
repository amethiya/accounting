import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function get(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function create(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function update(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function pause(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function resume(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function end(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/**
 * `expenses.create`. A save failure pauses the profile (T-1506 D6) and answers with that save's own error.
 * The error is sent as a reply rather than thrown, because a thrown error rolls the request transaction
 * back and the pause with it; the envelope is the error handler's own.
 */
export declare function runNow(request: FastifyRequest, reply: FastifyReply): Promise<void>;
