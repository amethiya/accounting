import { packingListView } from '@books/shared';
import type { PackingListView, PutPackingListBody } from '@books/shared';

import { assertAccountingShape } from './accounting.js';
import { apiFetch } from './client.js';

const pathOf = (documentId: string): string => `/sales/documents/${encodeURIComponent(documentId)}/packing-list`;

export async function getPackingList(documentId: string, signal?: AbortSignal): Promise<PackingListView> {
  const raw = await apiFetch<PackingListView>(pathOf(documentId), { signal });
  assertAccountingShape('GET packing list', packingListView, raw);
  return raw;
}

export const savePackingList = (documentId: string, body: PutPackingListBody): Promise<PackingListView> => apiFetch(pathOf(documentId), { method: 'PUT', body });
