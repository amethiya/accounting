import { z } from 'zod';

import { brandIdParams, brandTokens } from './contracts.js';

/**
 * T-2302 D6: the public brand payload a login page needs and nothing more. It never carries the partner id, footers,
 * sender names, audit fields or archived brands.
 */
export const publicBrandQuery = z.object({ host: z.string().trim().min(1).max(253) });
export type PublicBrandQuery = z.infer<typeof publicBrandQuery>;

export const publicBrand = z.object({
  brandId: z.string().uuid(),
  version: z.number().int(),
  source: z.enum(['host', 'default']),
  partnerSlug: z.string().nullable(),
  brand: brandTokens,
  faviconUrl: z.string().nullable(),
  support: z.object({ email: z.string().nullable(), phone: z.string().nullable(), url: z.string().nullable() }),
  poweredBy: z.object({ visible: z.boolean(), platformName: z.string() }),
});
export type PublicBrand = z.infer<typeof publicBrand>;

export const publicAssetParams = brandIdParams;
export const publicAssetQuery = z.object({ v: z.string().max(64).optional() });
export type PublicAssetQuery = z.infer<typeof publicAssetQuery>;
