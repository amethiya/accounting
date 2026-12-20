import type { FastifyReply, FastifyRequest } from 'fastify';
/**
 * HTTP translation for the stock reads and the valuation-method screens (T-1203). Decides
 * `valuesVisible` (cost and value fields need `accounting.view`, T-1201 D14, resolved against
 * the admitting assignment) and passes it down; the services never look at permissions.
 */
export { companyGuard } from './inventory.godowns.controller.js';
export declare function summary(request: FastifyRequest, reply: FastifyReply): Promise<never>;
export declare function byGodown(request: FastifyRequest, reply: FastifyReply): Promise<never>;
export declare function ledger(request: FastifyRequest, reply: FastifyReply): Promise<never>;
export declare function inventorySummary(request: FastifyRequest, reply: FastifyReply): Promise<never>;
export declare function valuationMethods(request: FastifyRequest, reply: FastifyReply): Promise<never>;
/** The route's key is `settings.edit` (Q-INV-13 A); the module key `inventory.view` is the second one, fail-closed. */
export declare function setValuationMethod(request: FastifyRequest, reply: FastifyReply): Promise<never>;
/** T-1708 D2: route key `inventory.view`; every column is a value, so `accounting.view` too, fail-closed. */
export declare function valuationReport(request: FastifyRequest, reply: FastifyReply): Promise<never>;
export declare function lowStockReport(request: FastifyRequest, reply: FastifyReply): Promise<never>;
