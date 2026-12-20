import type { CreateGodownBody, GodownDetail, GodownView, ListGodownsQuery, Paginated, UpdateGodownBody } from '@books/shared';
import type { InventoryCtx } from './inventory.types.js';
export declare function listGodowns(ctx: InventoryCtx, query: ListGodownsQuery): Promise<Paginated<GodownView>>;
/** `valuesVisible` is the controller's decision (T-1201 D14); the service only honours it. */
export declare function getGodown(ctx: InventoryCtx, id: string, valuesVisible: boolean): Promise<GodownDetail>;
export declare function createGodown(ctx: InventoryCtx, body: CreateGodownBody): Promise<GodownView>;
export declare function updateGodown(ctx: InventoryCtx, id: string, body: UpdateGodownBody): Promise<GodownView>;
export declare function setGodownStatus(ctx: InventoryCtx, id: string, status: 'active' | 'inactive'): Promise<GodownView>;
/** Moves the default flag atomically; the item masters' virtual opening stock follows it (T-1201 D7). */
export declare function makeDefault(ctx: InventoryCtx, id: string): Promise<GodownView>;
