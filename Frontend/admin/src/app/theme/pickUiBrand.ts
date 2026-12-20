import type { RuntimeBrand } from './runtimeBrand.js';

/**
 * Which brand the UI shows. Q-WL-08 A: the host's brand, always. This is the single place a future
 * "switch to my partner's brand after login" (Q-WL-08 B) would plug in. It never calls an authenticated endpoint.
 */
export function pickUiBrand(hostBrand: RuntimeBrand): RuntimeBrand {
  return hostBrand;
}
