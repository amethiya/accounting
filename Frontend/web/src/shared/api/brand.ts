import { currentBrand, publicBrand } from '@books/shared';
import type { CurrentBrand, PublicBrand } from '@books/shared';

import { apiFetch } from './client.js';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3200/api/v1';

/** `GET /public/brand?host=` (T-2302). Public, unauthenticated, so it bypasses the token interceptor on purpose.
 * Aborts after `timeoutMs`. The payload is validated against the shared contract. */
export async function getPublicBrand(host: string, timeoutMs: number): Promise<PublicBrand> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${API_URL}/public/brand?host=${encodeURIComponent(host)}`, {
      signal: controller.signal,
      // The API sends max-age=60; revalidate (ETag, cheap 304) so an edit is seen on the next check, not up to a minute later.
      cache: 'no-cache',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Brand request failed (${response.status}).`);
    return publicBrand.parse(await response.json());
  } finally {
    clearTimeout(timer);
  }
}

/** `GET /branding/current` (T-5601): the brand of the firm or company the person is working in, and its own address. */
export async function getCurrentBrand(signal?: AbortSignal): Promise<CurrentBrand> {
  return currentBrand.parse(await apiFetch<unknown>('/branding/current', signal ? { signal } : {}));
}

/** A path starting with `/api/` lives on the API: resolve it against the API origin (T-2311 D5). Other paths stay portal-relative. */
export function resolveBrandAssetUrl(path: string): string {
  if (!path.startsWith('/api/')) return path;
  try {
    return new URL(path, new URL(API_URL).origin).toString();
  } catch {
    return path;
  }
}
