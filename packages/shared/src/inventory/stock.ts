import { z } from 'zod';

import { reportMeta } from '../reports/common.js';
import { VALIDATION_CODES } from '../validation-codes.js';
import { isoDateString, stockMovementKind, valuationMethod } from './kinds.js';

/** Value fields are `null` whenever `valuesVisible` is false (T-1201 D14). */
const nullableMoney = z.string().nullable();

export const stockSummaryQuery = z.object({
  asOf: isoDateString.optional(),
  godownId: z.string().uuid().optional(),
  /** Comma-separated, at most 100. */
  itemIds: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : undefined))
    .refine((v) => v === undefined || (v.length <= 100 && v.every((id) => /^[0-9a-f-]{36}$/i.test(id))), VALIDATION_CODES.FORMAT_INVALID),
  search: z.string().trim().min(1).optional(),
  lowOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  /** Items holding more than their maximum. */
  overOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  groupId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  sort: z.enum(['name', 'code', 'quantity', 'value']).default('name'),
  order: z.enum(['asc', 'desc']).default('asc'),
});
export type StockSummaryQuery = z.infer<typeof stockSummaryQuery>;

export const stockRow = z.object({
  itemId: z.string().uuid(),
  name: z.string(),
  code: z.string().nullable(),
  unit: z.string(),
  quantity: z.string(),
  reorderLevel: z.string(),
  belowReorder: z.boolean(),
  maxStock: z.string().nullable().optional(),
  aboveMaximum: z.boolean().optional(),
  unitCost: nullableMoney,
  value: nullableMoney,
  costMissing: z.boolean().nullable(),
});
export type StockRow = z.infer<typeof stockRow>;

export const stockSummaryResponse = z.object({
  items: z.array(stockRow),
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  totals: z.object({ itemCount: z.number().int(), lowStockCount: z.number().int(), overStockCount: z.number().int().optional(), totalValue: nullableMoney }),
  asOf: isoDateString,
  valuesVisible: z.boolean(),
  method: valuationMethod,
});
export type StockSummaryResponse = z.infer<typeof stockSummaryResponse>;

export const stockByGodownQuery = z.object({
  asOf: isoDateString.optional(),
  itemId: z.string().uuid().optional(),
  godownId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type StockByGodownQuery = z.infer<typeof stockByGodownQuery>;

export const stockByGodownResponse = z.object({
  rows: z.array(
    z.object({
      godownId: z.string().uuid(),
      godownName: z.string(),
      itemId: z.string().uuid(),
      itemName: z.string(),
      unit: z.string(),
      quantity: z.string(),
      value: nullableMoney,
    }),
  ),
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  asOf: isoDateString,
  valuesVisible: z.boolean(),
});
export type StockByGodownResponse = z.infer<typeof stockByGodownResponse>;

export const itemLedgerQuery = z.object({
  from: isoDateString.optional(),
  to: isoDateString.optional(),
  godownId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(100),
});
export type ItemLedgerQuery = z.infer<typeof itemLedgerQuery>;

export const itemLedgerParams = z.object({ itemId: z.string().uuid() });

const qtyValue = z.object({ quantity: z.string(), value: nullableMoney });

export const itemLedgerRow = z.object({
  movementId: z.string().uuid().nullable(),
  date: isoDateString,
  kind: stockMovementKind.nullable(),
  documentType: z.string().nullable(),
  documentId: z.string().uuid().nullable(),
  documentNumber: z.string().nullable(),
  godownId: z.string().uuid(),
  godownName: z.string(),
  inQty: z.string(),
  outQty: z.string(),
  balanceQty: z.string(),
  unitCost: nullableMoney,
  inValue: nullableMoney,
  outValue: nullableMoney,
  balanceValue: nullableMoney,
  voided: z.literal(false),
});
export type ItemLedgerRow = z.infer<typeof itemLedgerRow>;

export const itemLedgerResponse = z.object({
  item: z.object({ id: z.string().uuid(), name: z.string(), code: z.string().nullable(), unit: z.string() }),
  method: valuationMethod,
  opening: qtyValue,
  openingForPage: qtyValue,
  rows: z.array(itemLedgerRow),
  closing: qtyValue,
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  valuesVisible: z.boolean(),
});
export type ItemLedgerResponse = z.infer<typeof itemLedgerResponse>;

export const inventorySummaryResponse = z.object({
  itemCount: z.number().int(),
  godownCount: z.number().int(),
  lowStockCount: z.number().int(),
  multiGodown: z.boolean(),
  inventoryEnabled: z.boolean(),
});
export type InventorySummaryResponse = z.infer<typeof inventorySummaryResponse>;

export const valuationMethodsResponse = z.object({
  years: z.array(
    z.object({
      financialYearId: z.string().uuid(),
      label: z.string(),
      method: valuationMethod,
      source: z.enum(['set', 'inherited', 'default']),
      changeable: z.boolean(),
      lockedReason: z.enum(['has_movements', 'period_locked']).nullable(),
    }),
  ),
});
export type ValuationMethodsResponse = z.infer<typeof valuationMethodsResponse>;

export const setValuationMethodBody = z.object({ method: valuationMethod }).strict();
export type SetValuationMethodBody = z.infer<typeof setValuationMethodBody>;
export const valuationMethodParams = z.object({ financialYearId: z.string().uuid() });

// T-6606: a value method for one item. Without one the item follows the company.
export const itemValuationMethods = z.object({
  item: z.object({ id: z.string().uuid(), name: z.string() }),
  years: z.array(
    z.object({
      financialYearId: z.string().uuid(),
      label: z.string(),
      /** The one in force for the item. */
      method: valuationMethod,
      /** The item's own, or null while it follows the company. */
      own: valuationMethod.nullable(),
      companyMethod: valuationMethod,
      changeable: z.boolean(),
      lockedReason: z.enum(['has_movements', 'period_locked']).nullable(),
    }),
  ),
});
export type ItemValuationMethods = z.infer<typeof itemValuationMethods>;
export const setItemValuationMethodBody = z.object({ method: valuationMethod.nullable() }).strict();
export type SetItemValuationMethodBody = z.infer<typeof setItemValuationMethodBody>;
export const itemValuationMethodParams = itemLedgerParams.extend({ financialYearId: z.string().uuid() });


// ----------------------------------------------------------------- T-1708 report reads

/** T-1708 D2: stock valuation as on a date. Every column is a value, so the caller needs `accounting.view`. */
export const stockValuationQuery = z.object({
  asOf: isoDateString.optional(),
  godownId: z.string().uuid().optional(),
  search: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type StockValuationQuery = z.infer<typeof stockValuationQuery>;

export const stockValuationRow = z.object({
  itemId: z.string().uuid(),
  itemName: z.string(),
  unit: z.string(),
  quantity: z.string(),
  unitCost: z.string(),
  value: z.string(),
  costMissing: z.boolean(),
  /** Set when the item has a value method of its own. */
  ownMethod: valuationMethod.optional(),
});
export type StockValuationRow = z.infer<typeof stockValuationRow>;

export const stockValuationResponse = z.object({
  meta: reportMeta,
  asOf: isoDateString,
  method: valuationMethod,
  rows: z.array(stockValuationRow),
  totals: z.object({ value: z.string(), items: z.number().int(), costMissingCount: z.number().int() }),
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
});
export type StockValuationResponse = z.infer<typeof stockValuationResponse>;

/** T-1708 D3: the low-stock list. Quantities only, for everyone. */
export const lowStockQuery = z.object({ godownId: z.string().uuid().optional() });
export type LowStockQuery = z.infer<typeof lowStockQuery>;

export const lowStockRow = z.object({
  itemId: z.string().uuid(),
  itemName: z.string(),
  unit: z.string(),
  quantity: z.string(),
  reorderLevel: z.string(),
  shortfall: z.string(),
  godownId: z.string().uuid().optional(),
});
export type LowStockRow = z.infer<typeof lowStockRow>;

export const lowStockResponse = z.object({
  meta: reportMeta,
  asOf: isoDateString,
  rows: z.array(lowStockRow),
  total: z.number().int(),
});
export type LowStockResponse = z.infer<typeof lowStockResponse>;

/**
 * T-6702: how quickly each item goes out. Quantities only. `outward` is what was sold or sent out and not returned, plus
 * what production used; transfers between godowns and stock corrections are not counted.
 */
export const STOCK_SPEEDS = ['fast', 'normal', 'slow', 'not_moving'] as const;
export const stockSpeed = z.enum(STOCK_SPEEDS);
export type StockSpeed = z.infer<typeof stockSpeed>;

const daysParam = (fallback: number) => z.coerce.number().int().min(1).max(3650).default(fallback);
export const stockSpeedQuery = z
  .object({
    dateFrom: isoDateString,
    dateTo: isoDateString,
    speed: stockSpeed.optional(),
    search: z.string().trim().min(1).optional(),
    /** Stock that lasts no longer than this many days is fast. */
    fastDays: daysParam(30),
    /** Stock that lasts longer than this many days is slow. */
    slowDays: daysParam(90),
  })
  .refine((q) => q.slowDays >= q.fastDays, { path: ['slowDays'], message: VALIDATION_CODES.TOO_SMALL });
export type StockSpeedQuery = z.infer<typeof stockSpeedQuery>;

export const stockSpeedRow = z.object({
  itemId: z.string().uuid(),
  itemName: z.string(),
  unit: z.string(),
  opening: z.string(),
  inward: z.string(),
  outward: z.string(),
  closing: z.string(),
  /** Average outward a day over the period. */
  perDay: z.string(),
  /** Whole days the closing stock lasts at that pace; null when nothing went out. */
  daysLeft: z.number().int().nullable(),
  lastOutOn: z.string().nullable(),
  speed: stockSpeed,
});
export type StockSpeedRow = z.infer<typeof stockSpeedRow>;

export const stockSpeedResponse = z.object({
  meta: reportMeta,
  dateFrom: isoDateString,
  dateTo: isoDateString,
  days: z.number().int(),
  fastDays: z.number().int(),
  slowDays: z.number().int(),
  rows: z.array(stockSpeedRow),
  counts: z.object({ fast: z.number().int(), normal: z.number().int(), slow: z.number().int(), not_moving: z.number().int() }),
  total: z.number().int(),
});
export type StockSpeedResponse = z.infer<typeof stockSpeedResponse>;
