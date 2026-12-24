import { assertBrand } from '@books/theme';

import { EMPTY_META } from './runtimeBrand.js';
import type { RuntimeBrand } from './runtimeBrand.js';

/** The brand of the signed-in person's workplace, kept until they sign out so a reload does not flash the platform's look. */
export const CONTEXT_KEY = '#signed-in';

const keyFor = (host: string) => `books.admin.brand.${host}`;

/** The last brand seen for this host (or `CONTEXT_KEY`), validated; null when absent, corrupt or storage is blocked. */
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
      isPartner: parsed.isPartner === true,
      brand: parsed.brand,
      meta: parsed.meta ?? EMPTY_META,
    };
  } catch {
    return null;
  }
}

export function writeCachedBrand(host: string, value: RuntimeBrand | null): void {
  try {
    if (value) window.localStorage.setItem(keyFor(host), JSON.stringify(value));
    else window.localStorage.removeItem(keyFor(host));
  } catch {
    // Storage blocked or full: the brand still applies for this session.
  }
}
