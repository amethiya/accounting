import type { FastifyReply, FastifyRequest } from 'fastify';
/**
 * Always answers 200 while the process itself is up — a down dependency is
 * reported inside the payload, never turned into a 5xx for the whole app.
 */
export declare function getHealthHandler(_request: FastifyRequest, reply: FastifyReply): Promise<never>;
