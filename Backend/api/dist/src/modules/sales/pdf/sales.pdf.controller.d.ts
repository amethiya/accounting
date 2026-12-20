import type { SalesDocType } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function makePdfHandler(docType: SalesDocType): (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
