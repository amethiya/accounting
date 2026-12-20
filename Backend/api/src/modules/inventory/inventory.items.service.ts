import type { CreateItemBody, ItemRecord, UpdateItemBody } from '@books/shared';
import type { PoolClient } from 'pg';

import { AppError } from '../../common/errors.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * T-1209 D1: the stock-keeping view of the item master. Store User creates and
 * corrects goods items here; the work is masters' (uniqueness, HSN rule, audit,
 * the D12 item-change guards), reached only through its public service.
 */
type Actor = mastersService.Actor;

export type CreateStockItemBody = Omit<CreateItemBody, 'itemType'>;
export type UpdateStockItemBody = Omit<UpdateItemBody, 'itemType'>;

export async function createStockItem(client: PoolClient, companyId: string, body: CreateStockItemBody, actor: Actor): Promise<ItemRecord> {
  return mastersService.createItem(client, companyId, { ...body, itemType: 'goods' }, actor);
}

export async function updateStockItem(
  client: PoolClient,
  companyId: string,
  id: string,
  body: UpdateStockItemBody,
  actor: Actor,
): Promise<ItemRecord> {
  const existing = await mastersService.getItem(client, companyId, id);
  if (existing.itemType !== 'goods') throw new AppError('INVENTORY_ITEM_NOT_STOCKABLE', { item: existing.name });
  return mastersService.updateItem(client, companyId, id, body, actor);
}
