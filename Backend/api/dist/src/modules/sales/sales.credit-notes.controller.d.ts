import type { FastifyReply, FastifyRequest } from 'fastify';
/** `sales.create`: a draft credit note from a posted invoice. */
export declare function createFromInvoice(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `sales.edit`: replaces every line of a draft at the version the caller saw. */
export declare function update(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `sales.approve` and the direct-post gate; `confirmed: true` is enforced by the body schema. */
export declare function post(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `sales.delete`; a posted change in a practice-controlled company is the managing firm's. */
export declare function voidCreditNote(request: FastifyRequest, reply: FastifyReply): Promise<void>;
