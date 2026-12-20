import type { FastifyReply, FastifyRequest } from 'fastify';
/** `purchase.create`: a draft debit note from a posted bill. */
export declare function createFromBill(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `purchase.edit`: replaces every line of a draft at the version the caller saw. */
export declare function update(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `purchase.approve` and the direct-post gate; `confirmed: true` is enforced by the body schema. */
export declare function post(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `purchase.delete`; a posted change in a practice-controlled company is the managing firm's. */
export declare function voidDebitNote(request: FastifyRequest, reply: FastifyReply): Promise<void>;
