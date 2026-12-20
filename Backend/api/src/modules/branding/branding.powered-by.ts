import type { BrandRow } from './branding.repository.js';

/**
 * T-2302 D5 (Q-WL-05 A, built on recommendation): the ONLY place the "Powered by" rule lives. Every partner brand is
 * white-label in v1 (no plans until M26), so it is hidden unless platform staff switched `show_powered_by` on for that
 * brand. The platform default never shows it. M26 replaces the body with a plan check; callers do not change.
 */
export interface PoweredBy {
  visible: boolean;
  platformName: string;
}

export function poweredBy(
  brand: Pick<BrandRow, 'isPlatformDefault' | 'showPoweredBy'>,
  platformDefault: { name: string },
): PoweredBy {
  return { visible: !brand.isPlatformDefault && brand.showPoweredBy, platformName: platformDefault.name };
}
