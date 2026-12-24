import { healthResponse } from '@books/shared';
import type { HealthResponse } from '@books/shared';

import { apiFetch } from './client.js';

/**
 * `GET /api/v1/health`. The response is validated against the shared schema, so
 * a backend change that breaks this shape surfaces here rather than as a blank
 * panel three components deeper.
 */
export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const raw = await apiFetch<unknown>('/health', signal ? { signal } : {});
  return healthResponse.parse(raw);
}

export type { HealthResponse };
