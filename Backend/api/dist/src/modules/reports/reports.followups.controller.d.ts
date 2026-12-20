import type { OutstandingSide } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
/** HTTP translation only (T-1712). The side comes from the route (which declares the side's key), never the client. */
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function summary(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function makeCreate(side: OutstandingSide): (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
export declare function makeUpdate(side: OutstandingSide): (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
export declare function makeClose(side: OutstandingSide): (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
