import { z } from 'zod';

/**
 * Online shop sales (K15): the monthly sales files a seller downloads from Amazon, Flipkart, Meesho or any other shop.
 * Each shop document is kept with its own number, state and tax, so it reaches the GST returns; the books get one
 * sales entry and one returns entry a month for each shop.
 */
export const SHOP_PLATFORMS = ['amazon', 'flipkart', 'meesho', 'other'] as const;
export const shopPlatform = z.enum(SHOP_PLATFORMS);
export type ShopPlatform = z.infer<typeof shopPlatform>;
export const SHOP_PLATFORM_NAMES: Record<Exclude<ShopPlatform, 'other'>, string> = { amazon: 'Amazon', flipkart: 'Flipkart', meesho: 'Meesho' };

/**
 * The GSTIN under which a shop collects tax at source: its fourteenth character is C. GSTR-1 Table 14 names the shop by it.
 */
export const SHOP_GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]C[0-9A-Z]$/;
export const shopGstin = z.string().trim().toUpperCase().regex(SHOP_GSTIN_RE, 'GSTIN_INVALID');

export const importShopMapping = z.object({
  platform: shopPlatform,
  /** The shop's name in the app. */
  name: z.string().trim().min(1).max(100),
  gstin: shopGstin.nullable(),
});
export type ImportShopMapping = z.infer<typeof importShopMapping>;

const money = z.string();
const heads = { taxable: money, igst: money, cgst: money, sgst: money, cess: money };
export const shopMonthTotals = z.object({
  /** YYYY-MM */
  month: z.string(),
  invoices: z.number().int(),
  returns: z.number().int(),
  cancelled: z.number().int(),
  sales: z.object(heads),
  returned: z.object(heads),
  net: money,
});
export type ShopMonthTotals = z.infer<typeof shopMonthTotals>;

export const shopImportSummary = z.object({
  /** What the files look like; null = not a layout the app knows, so the columns must be matched. */
  recognised: shopPlatform.nullable(),
  /** The shop the sales will be kept under: as the person chose it, else worked out from the files. */
  shop: importShopMapping.nullable(),
  /** The shop's GSTIN printed in the file, or kept from an earlier month. */
  gstinFound: z.string().nullable(),
  months: z.array(shopMonthTotals),
  /** Tax the shop says it collected at source. Shown for information; not entered in the books. */
  tcs: money,
});
export type ShopImportSummary = z.infer<typeof shopImportSummary>;

export const onlineShopView = z.object({
  id: z.string().uuid(),
  version: z.number().int(),
  platform: shopPlatform,
  name: z.string(),
  gstin: z.string().nullable(),
  /** The customer account that shows what the shop owes. */
  partyId: z.string().uuid(),
  documents: z.number().int(),
  lastDate: z.string().nullable(),
  months: z.array(z.object({ month: z.string(), sales: money, returned: money, tax: money })),
});
export type OnlineShopView = z.infer<typeof onlineShopView>;
export const onlineShopsResponse = z.object({ items: z.array(onlineShopView) });
export type OnlineShopsResponse = z.infer<typeof onlineShopsResponse>;
export const onlineShopIdParams = z.object({ id: z.string().uuid() });
export const updateOnlineShopBody = z.object({ expectedVersion: z.number().int().min(1), gstin: shopGstin.nullable() });
export type UpdateOnlineShopBody = z.infer<typeof updateOnlineShopBody>;
