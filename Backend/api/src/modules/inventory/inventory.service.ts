/**
 * The inventory module's public service interface (HANDOFF §3.1): other modules
 * import this barrel, never the repository.
 */
import * as inventoryRepo from './inventory.repository.js';
import type { InventoryCtx as GodownCtx } from './inventory.types.js';

/** T-1302: the godown reads sales needs (public service interface, never the repository). */
export interface GodownRef {
  id: string;
  name: string;
  isDefault: boolean;
  status: 'active' | 'inactive';
}
export async function getGodownsByIds(ctx: GodownCtx, ids: string[]): Promise<GodownRef[]> {
  return inventoryRepo.findGodownsByIds(ctx.client, ctx.companyId, [...new Set(ids)]);
}
export async function getDefaultGodown(ctx: GodownCtx): Promise<GodownRef | null> {
  return inventoryRepo.findDefaultGodown(ctx.client, ctx.companyId);
}

/** The store that holds our goods while job workers have them. `create` makes it the first time goods are sent. */
export async function getJobWorkGodown(ctx: GodownCtx, create: boolean): Promise<string | null> {
  const id = await inventoryRepo.findJobWorkGodown(ctx.client, ctx.companyId);
  if (id || !create) return id;
  await inventoryRepo.insertJobWorkGodown(ctx.client, ctx.companyId, 'With job workers', ctx.actor.userId);
  return inventoryRepo.findJobWorkGodown(ctx.client, ctx.companyId);
}

export { previewMovements, quantityOnHand, recordMovements, voidMovements } from './inventory.ledger.js';
// Batches and serial numbers: `cleanLots` is what a document runs on the picks typed on its lines.
export { carryLots, lotsLabel } from './inventory.lots.rules.js';
export { cleanLots, lotsEnabled, lotsOfMade } from './inventory.lots.service.js';
export { packingLinesFor } from './inventory.packing.service.js';
export { DEFAULT_GODOWN_NAME, provisionCompanyDefaults } from './inventory.provisioning.js';
export { registerStockSource } from './inventory.sources.js';
export type {
  InventoryCtx,
  MovementLineInput,
  PreviewMovementsResult,
  QuantityOnHandQuery,
  QuantityRow,
  RecordMovementsInput,
  RecordMovementsResult,
  StockSource,
  VoidMovementsResult,
} from './inventory.types.js';
// T-1202 — valuation (consumed by T-1203 and, later, T-1206 / M9).
export { itemLedger, listValuationMethods, setValuationMethod, valuationAsOf } from './inventory.valuation.service.js';
export type {
  ItemLedgerResult,
  LedgerRow,
  LedgerSnapshot,
  ValuationMethodEntry,
  ValuationResult,
  ValuationRow,
} from './inventory.valuation.service.js';
