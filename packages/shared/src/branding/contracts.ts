import { z } from 'zod';

/**
 * T-2301: wire contracts for /branding/brands. `brandTokens` mirrors the theme `Brand`; `assertBrand` (@books/theme)
 * stays the authority on the token set, so the colour maps are open records here.
 */
const colorMap = z.record(z.string(), z.string());

export const brandTokens = z.object({
  name: z.string().min(1).max(200),
  logo: z.string().min(1).max(500),
  colors: colorMap,
  darkColors: colorMap,
  radius: z.string(),
  fontFamily: z.string(),
  defaultLocale: z.string().min(1).max(10).optional(),
  strings: z.record(z.string(), z.record(z.string(), z.string())).optional(),
});
export type BrandTokens = z.infer<typeof brandTokens>;

export const brandStatus = z.enum(['active', 'archived']);
export type BrandStatus = z.infer<typeof brandStatus>;

export const brandListItem = z.object({
  id: z.string().uuid(),
  name: z.string(),
  isPlatformDefault: z.boolean(),
  status: brandStatus,
  partner: z.object({ id: z.string().uuid(), name: z.string(), slug: z.string() }).nullable(),
  logoUrl: z.string(),
  primaryLight: z.string(),
  primaryDark: z.string(),
  version: z.number().int(),
  updatedAt: z.string(),
});
export type BrandListItem = z.infer<typeof brandListItem>;

export const brandListQuery = z.object({
  status: z.enum(['active', 'archived', 'all']).default('active'),
  q: z.string().trim().max(100).optional(),
});
export type BrandListQuery = z.infer<typeof brandListQuery>;

export const brandListResponse = z.object({ items: z.array(brandListItem) });
export type BrandListResponse = z.infer<typeof brandListResponse>;

export const brandDetail = brandListItem.extend({
  brand: brandTokens,
  supportEmail: z.string().nullable(),
  supportPhone: z.string().nullable(),
  supportUrl: z.string().nullable(),
  emailSenderName: z.string().nullable(),
  emailFooter: z.string().nullable(),
  pdfFooter: z.string().nullable(),
  showPoweredBy: z.boolean(),
  hasLogoUpload: z.boolean(),
  hasFaviconUpload: z.boolean(),
  faviconUrl: z.string().nullable(),
  createdAt: z.string(),
  updatedBy: z.string().nullable(),
});
export type BrandDetail = z.infer<typeof brandDetail>;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v === undefined || v === null || v === '' ? null : v));

export const brandCreateRequest = z.object({
  name: z.string().trim().min(1).max(200),
  copyFromBrandId: z.string().uuid().optional(),
  partnerId: z.string().uuid().optional(),
});
export type BrandCreateRequest = z.infer<typeof brandCreateRequest>;

export const brandUpdateRequest = z.object({
  version: z.number().int().min(1),
  brand: brandTokens,
  supportEmail: optionalText(254),
  supportPhone: optionalText(30),
  supportUrl: optionalText(300),
  emailSenderName: z.string().trim().min(1).max(100),
  emailFooter: optionalText(1000),
  pdfFooter: optionalText(300),
  showPoweredBy: z.boolean(),
});
export type BrandUpdateRequest = z.infer<typeof brandUpdateRequest>;

export const brandAssignRequest = z.object({ version: z.number().int().min(1), partnerId: z.string().uuid().nullable() });
export type BrandAssignRequest = z.infer<typeof brandAssignRequest>;

export const brandVersionRequest = z.object({ version: z.number().int().min(1) });
export type BrandVersionRequest = z.infer<typeof brandVersionRequest>;

export const brandContrastViolation = z.object({
  mode: z.enum(['light', 'dark']),
  fg: z.string(),
  bg: z.string(),
  ratio: z.number(),
  min: z.number(),
});
export type BrandContrastViolation = z.infer<typeof brandContrastViolation>;

export const brandValidateRequest = z.object({ brand: z.unknown() });

export const brandValidateResponse = z.object({
  valid: z.boolean(),
  violations: z.array(brandContrastViolation),
  errors: z.array(z.object({ reason: z.string(), message: z.string() })),
});
export type BrandValidateResponse = z.infer<typeof brandValidateResponse>;

export const brandIdParams = z.object({ id: z.string().uuid() });
export const BRAND_ASSET_KINDS = ['logo', 'favicon'] as const;
export type BrandAssetKind = (typeof BRAND_ASSET_KINDS)[number];

/** Upload limits (D9). No SVG: it can carry script. */
export const BRAND_ASSET_LIMITS = {
  logo: { maxBytes: 512 * 1024, contentTypes: ['image/png', 'image/jpeg', 'image/webp'] },
  favicon: { maxBytes: 100 * 1024, contentTypes: ['image/png', 'image/x-icon'] },
} as const;
