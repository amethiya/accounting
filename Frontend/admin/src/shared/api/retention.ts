import { retentionOverview } from '@books/shared';
import type { RetentionOverview } from '@books/shared';

import { apiFetch } from './client.js';

/** `GET /api/v1/platform/retention` (T-4205 D6), validated against the shared schema. Read-only. */
export async function getRetentionOverview(signal?: AbortSignal): Promise<RetentionOverview> {
  const raw = await apiFetch<unknown>('/platform/retention', signal ? { signal } : {});
  return retentionOverview.parse(raw);
}

export type { RetentionOverview };
