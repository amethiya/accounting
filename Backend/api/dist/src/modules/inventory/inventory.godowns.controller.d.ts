import type { FastifyReply, FastifyRequest } from 'fastify';
import type { InventoryCtx } from './inventory.types.js';
/**
 * HTTP translation for godowns (T-1203). No business rule lives here; the one decision taken is
 * whether the caller may see the godown's stock value (T-1201 D14, the admitting assignment).
 */
export declare function companyGuard(request: FastifyRequest): Promise<void>;
export declare function inventoryCtx(request: FastifyRequest): InventoryCtx;
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<never>;
export declare function get(request: FastifyRequest, reply: FastifyReply): Promise<never>;
export declare function create(request: FastifyRequest, reply: FastifyReply): Promise<never>;
export declare function update(request: FastifyRequest, reply: FastifyReply): Promise<never>;
export declare function setStatus(request: FastifyRequest, reply: FastifyReply): Promise<never>;
export declare function makeDefault(request: FastifyRequest, reply: FastifyReply): Promise<never>;
