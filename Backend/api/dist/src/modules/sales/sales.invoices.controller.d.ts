import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function defaults(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `sales.create`; `post: true` also needs `sales.approve`, the direct-post gate (D5) and `confirmed: true`. */
export declare function create(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `sales.approve` and the direct-post gate; `confirmed: true` is enforced by the body schema. */
export declare function post(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `sales.delete`; a posted change in a practice-controlled company is the managing firm's (D8). */
export declare function voidInvoice(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function copy(request: FastifyRequest, reply: FastifyReply): Promise<void>;
