import type { RuntimeBrand } from './runtimeBrand.js';

/**
 * Which brand the UI shows (Q-WL-08, extended by T-5601). A partner's own address always shows that partner. On the
 * platform's address, someone signed in to a partner's firm or client sees that partner's brand.
 */
export function pickUiBrand(hostBrand: RuntimeBrand, contextBrand: RuntimeBrand | null): RuntimeBrand {
  return !hostBrand.isPartner && contextBrand?.isPartner ? contextBrand : hostBrand;
}
