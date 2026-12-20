import type { FastifyReply, FastifyRequest } from 'fastify';
import type { SalesTypeSpec } from './sales.types.js';
export declare function makeOrdersController(spec: SalesTypeSpec): {
    /** `sales.create`; `issue: true` also needs the D2 key and the direct-post gate. */
    create(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    /** The route holds the D2 key; the direct-post gate and the review lock apply here. */
    issue(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    /** `sales.delete`; voiding an issued document in a practice-controlled company is the managing firm's. */
    voidDocument(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    get(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    update(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    discard(request: FastifyRequest, reply: FastifyReply): Promise<void>;
};
export declare const quotationController: {
    /** `sales.create`; `issue: true` also needs the D2 key and the direct-post gate. */
    create(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    /** The route holds the D2 key; the direct-post gate and the review lock apply here. */
    issue(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    /** `sales.delete`; voiding an issued document in a practice-controlled company is the managing firm's. */
    voidDocument(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    get(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    update(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    discard(request: FastifyRequest, reply: FastifyReply): Promise<void>;
};
export declare const orderController: {
    /** `sales.create`; `issue: true` also needs the D2 key and the direct-post gate. */
    create(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    /** The route holds the D2 key; the direct-post gate and the review lock apply here. */
    issue(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    /** `sales.delete`; voiding an issued document in a practice-controlled company is the managing firm's. */
    voidDocument(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    get(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    update(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    discard(request: FastifyRequest, reply: FastifyReply): Promise<void>;
};
export declare const challanController: {
    /** `sales.create`; `issue: true` also needs the D2 key and the direct-post gate. */
    create(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    /** The route holds the D2 key; the direct-post gate and the review lock apply here. */
    issue(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    /** `sales.delete`; voiding an issued document in a practice-controlled company is the managing firm's. */
    voidDocument(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    get(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    update(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    discard(request: FastifyRequest, reply: FastifyReply): Promise<void>;
};
export declare function setOutcome(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function closeOrder(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function reopenOrder(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function convert(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function candidates(request: FastifyRequest, reply: FastifyReply): Promise<void>;
