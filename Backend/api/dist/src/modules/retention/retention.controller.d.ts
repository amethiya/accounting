import type { FastifyReply, FastifyRequest } from 'fastify';
/** HTTP translation only. Platform-scope callers only: a company or partner scope holding `settings.view` gets 403. */
export declare function getRetention(request: FastifyRequest, reply: FastifyReply): Promise<void>;
