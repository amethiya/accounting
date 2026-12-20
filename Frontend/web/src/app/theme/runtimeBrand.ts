import type { Brand } from '@books/theme';

import type { BrandMeta } from '../../shared/hooks/useTheme.js';

export type { BrandMeta };

/** A brand ready to apply. `brandId`/`version` are null for the bundled file brand. */
export interface RuntimeBrand {
  brandId: string | null;
  version: number | null;
  brand: Brand;
  meta: BrandMeta;
}

export const EMPTY_META: BrandMeta = {
  support: { email: null, phone: null, url: null },
  poweredBy: { visible: false, platformName: '' },
  faviconUrl: null,
};
