import { inventoryBarcodesRoutes } from './inventory.barcodes.routes.js';
import { inventoryCountsRoutes } from './inventory.counts.routes.js';
import { inventoryDocumentsRoutes } from './inventory.documents.routes.js';
import { inventoryGodownsRoutes } from './inventory.godowns.routes.js';
import './inventory.guards.js';
import { inventoryItemsRoutes } from './inventory.items.routes.js';
import { inventoryLotsRoutes } from './inventory.lots.routes.js';
import { inventoryPackingRoutes } from './inventory.packing.routes.js';
import { inventoryStockRoutes } from './inventory.stock.routes.js';
import { closingStockValue, openingStockValue } from './inventory.valuation.service.js';
import './inventory.year-end-check.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { registerPeriodicStockValuer } from '../accounting/accounting.service.js';

/** T-1704 D1: inventory tells accounting how to value stock for the P&L, balance sheet and trial balance (no posting). */
registerPeriodicStockValuer({
  openingValue: (ctx, date) => openingStockValue(ctx, date),
  closingValue: (ctx, date) => closingStockValue(ctx, date),
});

/**
 * Inventory (M14), under `/api/v1/inventory`. T-1201 registers four empty
 * sub-plugins so T-1203 (godowns, stock), T-1204 (documents) and T-1209 (items)
 * each edit disjoint files. Importing `inventory.guards.js` registers the
 * item-change guard with masters (T-1201 D12) when the app boots.
 */
export const inventoryRoutes: FastifyPluginAsyncZod = async (app) => {
  await app.register(inventoryGodownsRoutes);
  await app.register(inventoryStockRoutes);
  await app.register(inventoryDocumentsRoutes);
  await app.register(inventoryItemsRoutes);
  await app.register(inventoryLotsRoutes);
  await app.register(inventoryBarcodesRoutes);
  await app.register(inventoryPackingRoutes);
  await app.register(inventoryCountsRoutes);
};
