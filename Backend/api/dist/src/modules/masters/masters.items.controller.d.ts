import type { FastifyRequest } from 'fastify';
import type { ItemRecord, ItemResponse } from './masters.items.schema.js';
import { type PermissionSet } from '../../common/value-visibility.js';
/**
 * Item rate visibility (T-1209 D2/D3, HANDOFF §5.3). Applied to every item
 * response and every item write, whichever module's route carries it.
 * Cost fields: purchase rate, opening stock rate. Sale rate has its own rule.
 */
export declare function presentItem(item: ItemRecord, permissions: PermissionSet): ItemResponse;
export declare function presentItemForRequest(request: FastifyRequest, item: ItemRecord): Promise<ItemResponse>;
/** 403 when the body sets a rate the caller may not see (D3). A quantity (`openingStock`) is always allowed. */
export declare function assertItemRateWriteAllowed(request: FastifyRequest, body: unknown): Promise<void>;
