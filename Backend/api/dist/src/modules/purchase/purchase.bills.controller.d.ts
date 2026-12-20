import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function defaults(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `purchase.create`; `post: true` also needs `purchase.approve`, the direct-post gate (D5) and `confirmed: true`. */
export declare function create(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `purchase.approve` and the direct-post gate; `confirmed: true` is enforced by the body schema. */
export declare function post(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `purchase.delete`; a posted change in a practice-controlled company is the managing firm's (D8). */
export declare function voidBill(request: FastifyRequest, reply: FastifyReply): Promise<void>;
