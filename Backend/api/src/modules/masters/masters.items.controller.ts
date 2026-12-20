import type { FastifyRequest } from 'fastify';

import type { ItemRecord, ItemResponse } from './masters.items.schema.js';
import { callerPermissions } from '../../common/caller-permissions.js';
import { AppError } from '../../common/errors.js';
import { canSeeCost, canSeeSaleRate, type PermissionSet } from '../../common/value-visibility.js';

/**
 * Item rate visibility (T-1209 D2/D3, HANDOFF §5.3). Applied to every item
 * response and every item write, whichever module's route carries it.
 * Cost fields: purchase rate, opening stock rate. Sale rate has its own rule.
 */

export function presentItem(item: ItemRecord, permissions: PermissionSet): ItemResponse {
  const cost = canSeeCost(permissions);
  const sale = canSeeSaleRate(permissions);
  return {
    ...item,
    purchaseRate: cost ? item.purchaseRate : null,
    openingStockRate: cost ? item.openingStockRate : null,
    saleRate: sale ? item.saleRate : null,
    ratesVisible: { cost, sale },
  };
}

export async function presentItemForRequest(request: FastifyRequest, item: ItemRecord): Promise<ItemResponse> {
  return presentItem(item, await callerPermissions(request));
}

/** 403 when the body sets a rate the caller may not see (D3). A quantity (`openingStock`) is always allowed. */
export async function assertItemRateWriteAllowed(request: FastifyRequest, body: unknown): Promise<void> {
  const fields = (body ?? {}) as Record<string, unknown>;
  const setsCost = fields.purchaseRate !== undefined || fields.openingStockRate !== undefined;
  const setsSale = fields.saleRate !== undefined;
  if (!setsCost && !setsSale) return;
  const permissions = await callerPermissions(request);
  if ((setsCost && !canSeeCost(permissions)) || (setsSale && !canSeeSaleRate(permissions))) {
    throw new AppError('INVENTORY_VALUE_FIELD_FORBIDDEN');
  }
}
