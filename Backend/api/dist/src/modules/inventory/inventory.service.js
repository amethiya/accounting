/**
 * The inventory module's public service interface (HANDOFF §3.1): other modules
 * import this barrel, never the repository.
 */
import * as inventoryRepo from './inventory.repository.js';
export async function getGodownsByIds(ctx, ids) {
    return inventoryRepo.findGodownsByIds(ctx.client, ctx.companyId, [...new Set(ids)]);
}
export async function getDefaultGodown(ctx) {
    return inventoryRepo.findDefaultGodown(ctx.client, ctx.companyId);
}
export { previewMovements, quantityOnHand, recordMovements, voidMovements } from './inventory.ledger.js';
export { DEFAULT_GODOWN_NAME, provisionCompanyDefaults } from './inventory.provisioning.js';
export { registerStockSource } from './inventory.sources.js';
// T-1202 — valuation (consumed by T-1203 and, later, T-1206 / M9).
export { itemLedger, listValuationMethods, setValuationMethod, valuationAsOf } from './inventory.valuation.service.js';
//# sourceMappingURL=inventory.service.js.map