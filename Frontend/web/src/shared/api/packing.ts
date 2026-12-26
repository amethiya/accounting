import { packingSetup, packingUsage, paginated } from '@books/shared';
import type { PackingSetupBody, PackingUsageQuery, RecordListQuery } from '@books/shared';

import { moduleGet, moduleSend } from './module-client.js';

const base = '/inventory/packing';
export const listPackingSetups = (query: Partial<RecordListQuery>, signal?: AbortSignal) => moduleGet(base, paginated(packingSetup), query, signal);
export const getPackingUsage = (query: PackingUsageQuery, signal?: AbortSignal) => moduleGet(`${base}/usage`, packingUsage, query, signal);
export const getPackingSetup = (itemId: string, signal?: AbortSignal) => moduleGet(`${base}/items/${itemId}`, packingSetup, {}, signal);
export const savePackingSetup = (itemId: string, body: PackingSetupBody) => moduleSend('PUT', `${base}/items/${itemId}`, packingSetup, body);
