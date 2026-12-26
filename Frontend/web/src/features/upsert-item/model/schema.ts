import { VALIDATION_CODES, createItemBody, isSacCode, itemTracking, updateItemBody } from '@books/shared';
import type { CreateItemBody, ItemResponse, ItemTracking, ItemType, UpdateItemBody } from '@books/shared';
import { z } from 'zod';

import { zodIssueToken } from '../../../shared/i18n/index.js';

export interface ItemFormValues {
  name: string;
  code: string;
  itemType: ItemType;
  unit: string;
  hsnCode: string;
  taxRateId: string;
  saleRate: string;
  purchaseRate: string;
  openingStock: string;
  openingStockRate: string;
  reorderLevel: string;
  tracking: ItemTracking;
  tracksExpiry: boolean;
  alias: string;
  barcode: string;
  description: string;
  groupId: string;
  categoryId: string;
  maxStock: string;
  altUnit: string;
  altUnitFactor: string;
  altBarcode: string;
  schemeBuyQuantity: string;
  schemeFreeQuantity: string;
}

/** The fields that are empty until the person fills them in; empty is "none" for the server. */
const OPTIONAL_TEXT = ['alias', 'barcode', 'description', 'groupId', 'categoryId', 'altUnitFactor', 'altBarcode', 'schemeBuyQuantity', 'schemeFreeQuantity'] as const;
const trimZeros = (v: string | null): string => (v?.includes('.') ? v.replace(/\.?0+$/, '') : (v ?? ''));

export function blankItemFormValues(): ItemFormValues {
  return {
    name: '',
    code: '',
    itemType: 'goods',
    unit: '',
    hsnCode: '',
    taxRateId: '',
    saleRate: '0.0000',
    purchaseRate: '0.0000',
    openingStock: '0.0000',
    openingStockRate: '0.0000',
    reorderLevel: '0.0000',
    tracking: 'none',
    tracksExpiry: false,
    alias: '',
    barcode: '',
    description: '',
    groupId: '',
    categoryId: '',
    maxStock: '0.0000',
    altUnit: '',
    altUnitFactor: '',
    altBarcode: '',
    schemeBuyQuantity: '',
    schemeFreeQuantity: '',
  };
}

export function itemToFormValues(item: ItemResponse): ItemFormValues {
  return {
    name: item.name,
    code: item.code ?? '',
    itemType: item.itemType,
    unit: item.unit,
    hsnCode: item.hsnCode ?? '',
    taxRateId: item.taxRateId ?? '',
    saleRate: item.saleRate ?? '0.0000', // null = hidden from this caller (T-1209); T-1207 must not send it back
    purchaseRate: item.purchaseRate ?? '0.0000', // null = hidden from this caller (T-1209); T-1207 must not send it back
    openingStock: item.openingStock,
    openingStockRate: item.openingStockRate ?? '0.0000', // null = hidden from this caller (T-1209); T-1207 must not send it back
    reorderLevel: item.reorderLevel,
    tracking: item.tracking,
    tracksExpiry: item.tracksExpiry,
    alias: item.alias ?? '',
    barcode: item.barcode ?? '',
    description: item.description ?? '',
    groupId: item.groupId ?? '',
    categoryId: item.categoryId ?? '',
    maxStock: item.maxStock,
    altUnit: item.altUnit ?? '',
    altUnitFactor: trimZeros(item.altUnitFactor),
    altBarcode: item.altBarcode ?? '',
    schemeBuyQuantity: trimZeros(item.schemeBuyQuantity),
    schemeFreeQuantity: trimZeros(item.schemeFreeQuantity),
  };
}

/** `''` -> `undefined` on create, `''` -> `null` on update (T-0311 form-only preprocessing rule). */
function emptyToAbsent<M extends 'create' | 'edit'>(
  mode: M,
  value: string,
): M extends 'create' ? string | undefined : string | null {
  const trimmed = value.trim();
  if (trimmed !== '') {
    return trimmed as never;
  }
  return (mode === 'create' ? undefined : null) as never;
}

/** Builds the exact payload shape `createItemBody`/`updateItemBody` validate. For a service, `hsnCode` holds its SAC. */
function toPayload(values: ItemFormValues, mode: 'create' | 'edit'): Record<string, unknown> {
  const code = values.code.trim();
  const hsnCode = values.hsnCode.trim();
  return {
    name: values.name.trim(),
    code: emptyToAbsent(mode, code),
    itemType: values.itemType,
    unit: values.unit.trim().toUpperCase(),
    hsnCode: emptyToAbsent(mode, hsnCode),
    taxRateId: emptyToAbsent(mode, values.taxRateId),
    saleRate: values.saleRate,
    purchaseRate: values.purchaseRate,
    openingStock: values.openingStock,
    openingStockRate: values.openingStockRate,
    reorderLevel: values.reorderLevel,
    // A service holds no stock, so it has no batches either.
    tracking: values.itemType === 'goods' ? values.tracking : 'none',
    tracksExpiry: values.itemType === 'goods' && values.tracking !== 'none' && values.tracksExpiry,
    maxStock: values.maxStock,
    altUnit: emptyToAbsent(mode, values.altUnit.toUpperCase()),
    ...Object.fromEntries(OPTIONAL_TEXT.map((name) => [name, emptyToAbsent(mode, values[name])])),
  };
}

/** The rate groups the caller may set; a hidden group is left out of the request entirely (the server refuses one it may not see). */
export interface VisibleRates {
  cost: boolean;
  sale: boolean;
}

const COST_FIELDS = ['purchaseRate', 'openingStockRate'] as const;
const SALE_FIELDS = ['saleRate'] as const;

function withoutHiddenRates<T extends Record<string, unknown>>(payload: T, visible: VisibleRates): T {
  const out: Record<string, unknown> = { ...payload };
  if (!visible.cost) for (const f of COST_FIELDS) delete out[f];
  if (!visible.sale) for (const f of SALE_FIELDS) delete out[f];
  return out as T;
}

export function itemCreatePayload(values: ItemFormValues, visible: VisibleRates = { cost: true, sale: true }): CreateItemBody {
  return withoutHiddenRates(createItemBody.parse(toPayload(values, 'create')), visible);
}

export function itemUpdatePayload(values: ItemFormValues, visible: VisibleRates = { cost: true, sale: true }): UpdateItemBody {
  return withoutHiddenRates(updateItemBody.parse(toPayload(values, 'edit')), visible);
}

/** Filled in together or not at all. */
const PAIRS = [
  ['altUnit', 'altUnitFactor'],
  ['schemeBuyQuantity', 'schemeFreeQuantity'],
] as const;

/**
 * Client-side validation mirroring the API (T-0311 WP-E2): every issue
 * `createItemBody`/`updateItemBody` would raise, plus the UI-only "HSN is
 * required for goods" rule the service enforces (it can't live in the
 * shared Zod schema alone — see `createItemBody`'s doc comment — because it
 * depends on the sibling `itemType` field).
 */
export function buildItemFormSchema(mode: 'create' | 'edit') {
  return z
    .object({
      name: z.string(),
      code: z.string(),
      itemType: z.enum(['goods', 'service']),
      unit: z.string(),
      hsnCode: z.string(),
      taxRateId: z.string(),
      saleRate: z.string(),
      purchaseRate: z.string(),
      openingStock: z.string(),
      openingStockRate: z.string(),
      reorderLevel: z.string(),
      tracking: itemTracking,
      tracksExpiry: z.boolean(),
      alias: z.string(),
      barcode: z.string(),
      description: z.string(),
      groupId: z.string(),
      categoryId: z.string(),
      maxStock: z.string(),
      altUnit: z.string(),
      altUnitFactor: z.string(),
      altBarcode: z.string(),
      schemeBuyQuantity: z.string(),
      schemeFreeQuantity: z.string(),
    })
    .superRefine((values, ctx) => {
      const payload = toPayload(values, mode);
      const schema = mode === 'create' ? createItemBody : updateItemBody;
      const result = schema.safeParse(payload);
      if (!result.success) {
        for (const issue of result.error.issues) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: zodIssueToken(issue), path: issue.path });
        }
      }
      for (const [one, other] of PAIRS) {
        if ((values[one].trim() === '') !== (values[other].trim() === '')) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: VALIDATION_CODES.REQUIRED, path: [values[one].trim() === '' ? one : other] });
        }
      }
      if (values.itemType === 'goods' && values.hsnCode.trim() === '') {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: VALIDATION_CODES.HSN_REQUIRED_FOR_GOODS, path: ['hsnCode'] });
      }
      if (values.itemType === 'service' && values.hsnCode.trim() !== '' && !isSacCode(values.hsnCode.trim())) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: VALIDATION_CODES.HSN_NOT_ALLOWED_FOR_SERVICE, path: ['hsnCode'] });
      }
    });
}
