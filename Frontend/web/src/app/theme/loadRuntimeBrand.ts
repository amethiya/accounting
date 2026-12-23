import type { CurrentBrand, PublicBrand } from '@books/shared';
import { assertBrand } from '@books/theme';

import { applyBrandCopy, applyBrandVisuals, withAbsoluteAssets } from './applyRuntimeBrand.js';
import { CONTEXT_KEY, readCachedBrand, writeCachedBrand } from './brandCache.js';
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

/** What the address says, and what the signed-in person's workplace says; `pickUiBrand` decides between them. */
let hostBrand: RuntimeBrand | null = null;
let contextBrand: RuntimeBrand | null = null;

/** Step 1 of boot: the cached brands, else the bundled file brand. Synchronous. */
export function initialRuntimeBrand(host: string): RuntimeBrand {
  hostBrand = readCachedBrand(host) ?? { brandId: null, version: null, isPartner: false, brand: resolveBrand(), meta: EMPTY_META };
  contextBrand = readCachedBrand(CONTEXT_KEY);
  return withAbsoluteAssets(pickUiBrand(hostBrand, contextBrand));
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

function toRuntimeBrand(payload: PublicBrand, source: string): RuntimeBrand {
  assertBrand(payload.brand, source);
  return withAbsoluteAssets({
    brandId: payload.brandId,
    version: payload.version,
    isPartner: payload.source === 'host',
    brand: payload.brand,
    meta: { support: payload.support, poweredBy: payload.poweredBy, faviconUrl: payload.faviconUrl },
  });
}

/** Shows the brand `pickUiBrand` chooses now, in place, if it is not on screen already. */
async function show(): Promise<BrandLoadStatus> {
  if (!hostBrand) return 'unchanged';
  const next = pickUiBrand(hostBrand, contextBrand);
  if (current && current.brandId === next.brandId && current.version === next.version && current.meta.appUrl === next.meta.appUrl) return 'unchanged';
  current = next;
  applyBrandVisuals(next);
  await i18nReady;
  // A newer change may have arrived while the translations were loading.
  if (current !== next) return 'unchanged';
  applyBrandCopy(next);
  listeners.forEach((listener) => listener(next));
  return 'applied';
}

/**
 * Fetch the host brand; if it differs from what is installed, validate and apply it in place.
 * 'failed' (timeout, network, invalid payload) leaves what is installed untouched.
 */
export async function loadRuntimeBrand(host: string, timeoutMs = BRAND_TIMEOUT_MS): Promise<BrandLoadStatus> {
  lastCheck = Date.now();
  try {
    const next = toRuntimeBrand(await getPublicBrand(host, timeoutMs), `host:${host}`);
    writeCachedBrand(host, next);
    hostBrand = next;
    return await show();
  } catch {
    return 'failed';
  }
}

type ContextBrandSource = () => Promise<CurrentBrand>;
let contextSource: ContextBrandSource | null = null;

async function loadContextBrand(): Promise<void> {
  const source = contextSource;
  if (!source || hostBrand?.isPartner) return;
  try {
    const payload = await source();
    const next = toRuntimeBrand(payload, 'signed-in');
    next.meta.appUrl = payload.appUrl;
    // Another firm was opened, or the person signed out, while this was on its way.
    if (contextSource !== source) return;
    contextBrand = next;
    writeCachedBrand(CONTEXT_KEY, next.isPartner ? next : null);
    await show();
  } catch {
    // The look stays as it is; the next check tries again.
  }
}

/** T-5601: follow the brand of the place the person works in (`source` asks the API), or with null forget it: they signed out. */
export async function followContextBrand(source: ContextBrandSource | null): Promise<void> {
  contextSource = source;
  if (source) return loadContextBrand();
  contextBrand = null;
  writeCachedBrand(CONTEXT_KEY, null);
  await show();
}

/** D3: re-check every 5 minutes and on window focus (at most once a minute); hidden tabs skip. Returns a stop function. */
export function startBrandRefresh(host: string): () => void {
  const check = () => {
    if (document.visibilityState === 'hidden') return;
    void loadRuntimeBrand(host);
    void loadContextBrand();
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
