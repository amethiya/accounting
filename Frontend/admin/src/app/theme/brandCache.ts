import { assertBrand } from '@books/theme';

import { EMPTY_META } from './runtimeBrand.js';
import type { RuntimeBrand } from './runtimeBrand.js';

const keyFor = (host: string) => `books.admin.brand.${host}`;

/** The last brand seen for this host, validated; null when absent, corrupt or storage is blocked. */
export function readCachedBrand(host: string): RuntimeBrand | null {
  try {
    const raw = window.localStorage.getItem(keyFor(host));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RuntimeBrand> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    assertBrand(parsed.brand, `cache:${host}`);
    return {
      brandId: typeof parsed.brandId === 'string' ? parsed.brandId : null,
      version: typeof parsed.version === 'number' ? parsed.version : null,
      brand: parsed.brand,
      meta: parsed.meta ?? EMPTY_META,
    };
  } catch {
    return null;
  }
}

export function writeCachedBrand(host: string, value: RuntimeBrand): void {
  try {
    window.localStorage.setItem(keyFor(host), JSON.stringify(value));
  } catch {
    // Storage blocked or full: the brand still applies for this session.
  }
}
