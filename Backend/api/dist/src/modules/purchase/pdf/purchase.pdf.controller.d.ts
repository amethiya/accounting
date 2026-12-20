import type { PurchaseDocType } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
/** T-1407: HTTP translation. The document type comes from the route, never the client; the company from the session. */
export declare function makePurchasePdfHandler(docType: Extract<PurchaseDocType, 'purchase_order' | 'debit_note'>): (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
