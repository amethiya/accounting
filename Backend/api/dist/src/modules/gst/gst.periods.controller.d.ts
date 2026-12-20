import type { FastifyReply, FastifyRequest } from 'fastify';
/** HTTP translation only (T-1908): the company comes from the session, never the client. */
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function get(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function drift(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare const prepare: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
export declare const unprepare: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
export declare const file: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
export declare const reopen: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
