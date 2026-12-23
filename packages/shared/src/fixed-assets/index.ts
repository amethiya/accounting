import { Decimal } from 'decimal.js';
import { z } from 'zod';

import { isoDay, moneyOrZero, optionalDay, optionalId, optionalPercent, optionalText, percentString, positiveMoney, recordListQuery, recordName, recordVersion, refView } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** Straight line (the same amount each year) or written down value (a percentage of what is left). */
export const depreciationMethod = z.enum(['slm', 'wdv']);
export type DepreciationMethod = z.infer<typeof depreciationMethod>;
export const assetStatus = z.enum(['active', 'disposed']);
export type AssetStatus = z.infer<typeof assetStatus>;

/** Useful life in years, up to one decimal place handled as text to stay exact. */
const lifeYears = z
  .string({ invalid_type_error: VALIDATION_CODES.REQUIRED })
  .regex(/^\d{1,3}(\.\d{1,2})?$/, VALIDATION_CODES.FORMAT_INVALID)
  .refine((v) => Number(v) > 0, VALIDATION_CODES.TOO_SMALL);

/** A statutory starting point: Companies Act Schedule II life and the income-tax block rate, dated. */
export const assetTemplateView = z.object({
  key: z.string(),
  nameEn: z.string(),
  nameHi: z.string(),
  lifeYears: z.string(),
  residualPercent: z.string(),
  taxRate: z.string(),
  effectiveFrom: z.string(),
});
export type AssetTemplateView = z.infer<typeof assetTemplateView>;

export const assetCategoryBody = z
  .object({
    name: recordName(),
    method: depreciationMethod,
    lifeYears,
    residualPercent: percentString,
    /** Yearly percentage for the written down value method; blank works it out from the life and residual value. */
    wdvRate: optionalPercent,
    /** Income-tax block rate; blank leaves the category out of the income-tax working. */
    taxRate: optionalPercent,
    /** The books account that carries the cost; blank creates one named after the category under Fixed Assets. */
    assetLedgerId: optionalId,
  })
  .strict();
export type AssetCategoryBody = z.infer<typeof assetCategoryBody>;
export const assetCategoryUpdateBody = assetCategoryBody.omit({ assetLedgerId: true }).extend({ version: recordVersion }).strict();
export type AssetCategoryUpdateBody = z.infer<typeof assetCategoryUpdateBody>;

export const assetCategoryView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  method: depreciationMethod,
  lifeYears: z.string(),
  residualPercent: z.string(),
  wdvRate: z.string().nullable(),
  taxRate: z.string().nullable(),
  assetLedger: refView,
  assetCount: z.number().int(),
  version: z.number().int(),
});
export type AssetCategoryView = z.infer<typeof assetCategoryView>;

const assetFields = z.object({
  name: recordName(160),
  categoryId: z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).uuid(),
  purchaseDate: isoDay,
  putToUseDate: isoDay,
  cost: positiveMoney,
  residualValue: moneyOrZero,
  method: depreciationMethod,
  lifeYears,
  wdvRate: optionalPercent,
  /** Depreciation already charged before the asset was entered here, and the day it was charged up to. */
  openingAccumulated: moneyOrZero,
  openingAsOf: optionalDay,
  supplierId: optionalId,
  location: optionalText(120),
  serialNumber: optionalText(80),
  notes: optionalText(1000),
});
type AssetFields = z.infer<typeof assetFields>;
function checkAsset(v: AssetFields, ctx: z.RefinementCtx): void {
  const issue = (path: string, message: string, params?: Record<string, string>) =>
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message, ...(params ? { params } : {}) });
  if (v.putToUseDate < v.purchaseDate) issue('putToUseDate', VALIDATION_CODES.DATE_RANGE_INVALID);
  // Zod still runs this check when a money field is not a number; that field already has its own message.
  if ([v.cost, v.residualValue, v.openingAccumulated].some((amount) => !/^\d+(\.\d+)?$/.test(String(amount)))) return;
  if (new Decimal(v.residualValue).gt(v.cost)) issue('residualValue', VALIDATION_CODES.TOO_LARGE, { max: v.cost });
  if (new Decimal(v.openingAccumulated).plus(v.residualValue).gt(v.cost)) issue('openingAccumulated', VALIDATION_CODES.TOO_LARGE, { max: new Decimal(v.cost).minus(v.residualValue).toFixed(2) });
  if (Number(v.openingAccumulated) > 0 && v.openingAsOf === null) issue('openingAsOf', VALIDATION_CODES.REQUIRED);
  if (v.openingAsOf !== null && v.openingAsOf < v.putToUseDate) issue('openingAsOf', VALIDATION_CODES.DATE_RANGE_INVALID);
}
export const assetBody = assetFields.strict().superRefine(checkAsset);
export type AssetBody = z.infer<typeof assetBody>;
export const assetUpdateBody = assetFields.extend({ version: recordVersion }).strict().superRefine(checkAsset);
export type AssetUpdateBody = z.infer<typeof assetUpdateBody>;

export const assetListQuery = recordListQuery.extend({ status: z.enum(['active', 'disposed', 'all']).default('active'), categoryId: z.string().uuid().optional() });
export type AssetListQuery = z.infer<typeof assetListQuery>;

export const assetView = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  category: refView,
  status: assetStatus,
  purchaseDate: z.string(),
  putToUseDate: z.string(),
  cost: z.string(),
  accumulated: z.string(),
  bookValue: z.string(),
  depreciatedUpTo: z.string().nullable(),
  version: z.number().int(),
});
export type AssetView = z.infer<typeof assetView>;

export const depreciationEntryView = z.object({
  id: z.string().uuid(),
  fromDate: z.string(),
  toDate: z.string(),
  amount: z.string(),
  bookValueAfter: z.string(),
  voucherId: z.string().uuid().nullable(),
  onDisposal: z.boolean(),
});

export const assetDetail = assetView.extend({
  residualValue: z.string(),
  method: depreciationMethod,
  lifeYears: z.string(),
  wdvRate: z.string().nullable(),
  openingAccumulated: z.string(),
  openingAsOf: z.string().nullable(),
  supplier: refView.nullable(),
  location: z.string().nullable(),
  serialNumber: z.string().nullable(),
  notes: z.string().nullable(),
  /** The money figures and dates are fixed once depreciation has been posted. */
  locked: z.boolean(),
  entries: z.array(depreciationEntryView),
  disposal: z
    .object({ date: z.string(), saleAmount: z.string(), gainOrLoss: z.string(), reason: z.string().nullable(), voucherId: z.string().uuid().nullable() })
    .nullable(),
});
export type AssetDetail = z.infer<typeof assetDetail>;

export const assetSummary = z.object({ activeCount: z.number().int(), cost: z.string(), accumulated: z.string(), bookValue: z.string(), lastRunTo: z.string().nullable() });
export type AssetSummary = z.infer<typeof assetSummary>;

export const depreciationPreviewQuery = z.object({ to: isoDay });
export const depreciationRowView = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  categoryName: z.string(),
  fromDate: z.string(),
  toDate: z.string(),
  bookValueBefore: z.string(),
  amount: z.string(),
  bookValueAfter: z.string(),
});
export type DepreciationRowView = z.infer<typeof depreciationRowView>;
export const depreciationPreview = z.object({ to: z.string(), total: z.string(), rows: z.array(depreciationRowView) });
export type DepreciationPreview = z.infer<typeof depreciationPreview>;

export const depreciationRunBody = z.object({ to: isoDay, narration: optionalText(500) }).strict();
export type DepreciationRunBody = z.infer<typeof depreciationRunBody>;
export const depreciationRunView = z.object({
  id: z.string().uuid(),
  toDate: z.string(),
  total: z.string(),
  assetCount: z.number().int(),
  status: z.enum(['posted', 'voided']),
  voucherId: z.string().uuid().nullable(),
  /** Only the newest posted run can be undone. */
  canUndo: z.boolean(),
  version: z.number().int(),
  createdAt: z.string(),
});
export type DepreciationRunView = z.infer<typeof depreciationRunView>;

export const assetDisposeBody = z
  .object({
    date: isoDay,
    /** What the asset was sold for, without GST. Zero when it was scrapped. */
    saleAmount: moneyOrZero,
    /** The account the money went to, or the account the sale invoice was booked in. */
    proceedsLedgerId: optionalId,
    reason: optionalText(500),
    version: recordVersion,
  })
  .strict()
  .superRefine((v, ctx) => {
    if (Number(v.saleAmount) > 0 && v.proceedsLedgerId === null) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['proceedsLedgerId'], message: VALIDATION_CODES.REQUIRED });
  });
export type AssetDisposeBody = z.infer<typeof assetDisposeBody>;

export const taxBlockQuery = z.object({ fyStart: isoDay.optional() });
export const taxBlockRow = z.object({
  rate: z.string(),
  opening: z.string(),
  /** Typed by the user for this year, or carried from last year's working. */
  openingSource: z.enum(['entered', 'carried']),
  additionsFull: z.string(),
  additionsHalf: z.string(),
  saleProceeds: z.string(),
  depreciation: z.string(),
  closing: z.string(),
  /** Sale money above the block's value: short-term capital gain. */
  excess: z.string(),
});
export type TaxBlockRow = z.infer<typeof taxBlockRow>;
export const taxBlockReport = z.object({ fyStart: z.string(), fyEnd: z.string(), label: z.string(), rows: z.array(taxBlockRow), totalDepreciation: z.string() });
export type TaxBlockReport = z.infer<typeof taxBlockReport>;
export const taxOpeningBody = z.object({ fyStart: isoDay, rate: percentString, opening: moneyOrZero }).strict();
export type TaxOpeningBody = z.infer<typeof taxOpeningBody>;
