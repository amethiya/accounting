import type { FastifyReply, FastifyRequest } from 'fastify';
export declare const list: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
export declare const get: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
export declare const update: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
export declare const discard: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
/** `purchase.create`; `issue: true` also needs the direct-post gate (Q-PUR-16 A: `purchase.create` holders issue directly). */
export declare function create(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** The route holds `purchase.create`; the direct-post gate and the review lock apply here. */
export declare function issue(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `purchase.delete`; voiding an issued order in a practice-controlled company is the managing firm's. */
export declare function voidOrder(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function close(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function reopen(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `purchase.create` and the `purchase_orders` feature (checked in the service). The result is a bill draft. */
export declare function convert(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function candidates(request: FastifyRequest, reply: FastifyReply): Promise<void>;
