import { assertBrand } from '@books/theme';
import type { Brand } from '@books/theme';

import { applyBrandCopy, applyBrandVisuals, withAbsoluteAssets } from './applyRuntimeBrand.js';
import { readCachedBrand, writeCachedBrand } from './brandCache.js';
import { pickUiBrand } from './pickUiBrand.js';
import { resolveBrand } from './resolveBrand.js';
import type { RuntimeBrand } from './runtimeBrand.js';
import { EMPTY_META } from './runtimeBrand.js';
import { getPublicBrand } from '../../shared/api/brand.js';

export const BRAND_TIMEOUT_MS = 1500;
const RECHECK_MS = 5 * 60_000;
const FOCUS_MIN_GAP_MS = 60_000;

/** T-2311 D2: the host, overridable in dev only. */
export function brandHost(): string {
  const override = import.meta.env.DEV ? import.meta.env.VITE_BRAND_HOST : undefined;
  return override || window.location.hostname;
}

/** Step 1 of boot: the cached brand for this host, else the bundled file brand. Synchronous. */
export function initialRuntimeBrand(host: string): RuntimeBrand {
  const cached = readCachedBrand(host);
  if (cached) return withAbsoluteAssets(cached);
  return { brandId: null, version: null, brand: resolveBrand(), meta: EMPTY_META };
}

type Listener = (value: RuntimeBrand) => void;
const listeners = new Set<Listener>();
let current: RuntimeBrand | null = null;
let lastCheck = 0;

export function subscribeBrand(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setInstalledBrand(value: RuntimeBrand): void {
  current = value;
}

export function getInstalledBrand(): RuntimeBrand | null {
  return current;
}

let markI18nReady: () => void = () => undefined;
const i18nReady = new Promise<void>((resolve) => {
  markI18nReady = resolve;
});
/** main.tsx calls this once `initI18n` has finished; brand copy is applied only after that. */
export function signalI18nReady(): void {
  markI18nReady();
}

export type BrandLoadStatus = 'applied' | 'unchanged' | 'failed';

/**
 * Fetch the host brand; if it differs from what is installed, validate and apply it in place.
 * 'failed' (timeout, network, invalid payload) leaves what is installed untouched.
 */
export async function loadRuntimeBrand(host: string, timeoutMs = BRAND_TIMEOUT_MS): Promise<BrandLoadStatus> {
  lastCheck = Date.now();
  try {
    const payload = await getPublicBrand(host, timeoutMs);
    if (current && current.brandId === payload.brandId && current.version === payload.version) return 'unchanged';
    assertBrand(payload.brand, `host:${host}`);
    const brand: Brand = payload.brand;
    const next = pickUiBrand(
      withAbsoluteAssets({
        brandId: payload.brandId,
        version: payload.version,
        brand,
        meta: { support: payload.support, poweredBy: payload.poweredBy, faviconUrl: payload.faviconUrl },
      }),
    );
    writeCachedBrand(host, next);
    current = next;
    applyBrandVisuals(next);
    await i18nReady;
    applyBrandCopy(next);
    listeners.forEach((listener) => listener(next));
    return 'applied';
  } catch {
    return 'failed';
  }
}

/** D3: re-check every 5 minutes and on window focus (at most once a minute); hidden tabs skip. Returns a stop function. */
export function startBrandRefresh(host: string): () => void {
  const check = () => {
    if (document.visibilityState === 'hidden') return;
    void loadRuntimeBrand(host);
  };
  const onFocus = () => {
    if (Date.now() - lastCheck >= FOCUS_MIN_GAP_MS) check();
  };
  const timer = window.setInterval(check, RECHECK_MS);
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onFocus);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('visibilitychange', onFocus);
  };
}
