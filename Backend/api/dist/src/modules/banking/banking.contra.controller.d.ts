import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function get(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `banking.create`; `post: true` also needs `banking.approve`, the direct-post gate and `confirmed: true` (T-1603 D4). */
export declare function create(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `banking.edit`: replaces the whole draft at the version the caller saw; `post: true` also posts it. */
export declare function update(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `banking.approve` and the direct-post gate; `confirmed: true` is enforced by the body schema. */
export declare function post(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function discard(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `banking.delete`; a posted change in a practice-controlled company is the managing firm's (T-1603 D6). */
export declare function voidDocument(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** A contra has no allocations: `PUT /banking/contras/:id/allocations` is not found (T-1604 AC3). */
export declare function noAllocations(): Promise<void>;
