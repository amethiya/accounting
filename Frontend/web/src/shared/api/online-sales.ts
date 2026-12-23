import { onlineShopView, onlineShopsResponse } from '@books/shared';
import type { OnlineShopView, OnlineShopsResponse, UpdateOnlineShopBody } from '@books/shared';
import type { z } from 'zod';

import { apiFetch } from './client.js';

/** The online shops a company sells on (T-5702). Their files come in through `shared/api/imports.ts`. */

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) throw new Error(`shared/api/online-sales.ts: ${what} did not match the shared schema: ${result.error.message}`);
  }
  return raw as z.infer<S>;
}

/** `sales.view`. */
export async function listOnlineShops(signal?: AbortSignal): Promise<OnlineShopsResponse> {
  return checked(onlineShopsResponse, await apiFetch<unknown>('/online-sales/shops', { signal }), 'GET /online-sales/shops');
}

/** `sales.edit`. */
export async function updateOnlineShop(id: string, body: UpdateOnlineShopBody): Promise<OnlineShopView> {
  return checked(onlineShopView, await apiFetch<unknown>(`/online-sales/shops/${encodeURIComponent(id)}`, { method: 'PATCH', body }), 'PATCH /online-sales/shops/:id');
}
