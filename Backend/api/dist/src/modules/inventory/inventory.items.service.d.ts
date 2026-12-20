import type { CreateItemBody, ItemRecord, UpdateItemBody } from '@books/shared';
import type { PoolClient } from 'pg';
import * as mastersService from '../masters/masters.service.js';
/**
 * T-1209 D1: the stock-keeping view of the item master. Store User creates and
 * corrects goods items here; the work is masters' (uniqueness, HSN rule, audit,
 * the D12 item-change guards), reached only through its public service.
 */
type Actor = mastersService.Actor;
export type CreateStockItemBody = Omit<CreateItemBody, 'itemType'>;
export type UpdateStockItemBody = Omit<UpdateItemBody, 'itemType'>;
export declare function createStockItem(client: PoolClient, companyId: string, body: CreateStockItemBody, actor: Actor): Promise<ItemRecord>;
export declare function updateStockItem(client: PoolClient, companyId: string, id: string, body: UpdateStockItemBody, actor: Actor): Promise<ItemRecord>;
export {};
