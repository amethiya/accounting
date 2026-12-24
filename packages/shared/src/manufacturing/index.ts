import { z } from 'zod';

import { lotPicks } from '../inventory/lots.js';
import { isoDay, moneyOrZero, optionalDay, optionalId, optionalText, percentString, positiveQuantity, quantityOrZero, recordListQuery, recordName, recordVersion, refView } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

const requiredId = z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).uuid(VALIDATION_CODES.REQUIRED);

// ------------------------------------------------------------------ recipes (bills of materials)

/** What goes into one batch of an item. Costs are null to a person who may not see them. */
export const recipeBody = z
  .object({
    itemId: requiredId,
    /** How many units one batch makes. */
    makes: positiveQuantity,
    /** Labour, power and other cost of one batch. Left out by a person who may not see costs. */
    extraCost: moneyOrZero.optional(),
    active: z.boolean().default(true),
    notes: optionalText(1000),
    lines: z
      .array(z.object({ itemId: requiredId, quantity: positiveQuantity, wastePercent: percentString.nullable().default('0').transform((v) => v ?? '0') }).strict())
      .min(1, VALIDATION_CODES.TOO_FEW)
      .max(100, VALIDATION_CODES.TOO_MANY),
  })
  .strict();
export type RecipeBody = z.infer<typeof recipeBody>;
export const recipeUpdateBody = recipeBody.extend({ version: recordVersion });
export type RecipeUpdateBody = z.infer<typeof recipeUpdateBody>;

export const recipeView = z.object({
  id: z.string().uuid(),
  item: refView,
  unit: z.string(),
  makes: z.string(),
  materials: z.number(),
  active: z.boolean(),
  /** What one unit should cost at today's stock prices. */
  unitCost: z.string().nullable(),
  version: z.number(),
});
export type RecipeView = z.infer<typeof recipeView>;
export const recipeDetail = recipeView.extend({
  extraCost: z.string().nullable(),
  notes: z.string().nullable(),
  /** True when a material has no known price, so the cost is too low. */
  costMissing: z.boolean(),
  lines: z.array(
    z.object({
      id: z.string().uuid(),
      item: refView,
      unit: z.string(),
      quantity: z.string(),
      wastePercent: z.string(),
      /** The recipe that makes this material, when it is made here too. */
      recipeId: z.string().uuid().nullable(),
      unitCost: z.string().nullable(),
      cost: z.string().nullable(),
    }),
  ),
});
export type RecipeDetail = z.infer<typeof recipeDetail>;

// ------------------------------------------------------------------ work orders

export const WORK_ORDER_STATUSES = ['planned', 'in_progress', 'done', 'cancelled'] as const;
export const workOrderStatus = z.enum(WORK_ORDER_STATUSES);
export type WorkOrderStatus = z.infer<typeof workOrderStatus>;

export const workOrderBody = z
  .object({
    recipeId: requiredId,
    quantity: positiveQuantity,
    dueOn: optionalDay,
    /** Where materials are taken from and finished goods kept; the default store when left out. */
    fromGodownId: optionalId,
    toGodownId: optionalId,
    notes: optionalText(1000),
  })
  .strict();
export type WorkOrderBody = z.infer<typeof workOrderBody>;
export const workOrderUpdateBody = workOrderBody.extend({ version: recordVersion });
export type WorkOrderUpdateBody = z.infer<typeof workOrderUpdateBody>;
export const workOrderListQuery = recordListQuery.extend({ status: z.enum([...WORK_ORDER_STATUSES, 'open', 'all']).default('open') });
export type WorkOrderListQuery = z.infer<typeof workOrderListQuery>;

export const workOrderView = z.object({
  id: z.string().uuid(),
  code: z.string(),
  item: refView,
  unit: z.string(),
  quantity: z.string(),
  made: z.string(),
  status: workOrderStatus,
  dueOn: z.string().nullable(),
  late: z.boolean(),
  version: z.number(),
});
export type WorkOrderView = z.infer<typeof workOrderView>;

export const productionMoveKind = z.enum(['issue', 'return', 'finish']);
export type ProductionMoveKind = z.infer<typeof productionMoveKind>;
export const productionMoveView = z.object({
  id: z.string().uuid(),
  kind: productionMoveKind,
  date: z.string(),
  note: z.string().nullable(),
  scrapped: z.string(),
  extraCost: z.string().nullable(),
  /** The newest step can be undone; earlier ones only after it. */
  latest: z.boolean(),
  lines: z.array(z.object({ item: refView, unit: z.string(), quantity: z.string(), unitCost: z.string().nullable() })),
});
export type ProductionMoveView = z.infer<typeof productionMoveView>;
export const workOrderDetail = workOrderView.extend({
  recipeId: z.string().uuid(),
  scrapped: z.string(),
  fromGodownId: z.string().uuid().nullable(),
  toGodownId: z.string().uuid().nullable(),
  notes: z.string().nullable(),
  cancelReason: z.string().nullable(),
  /** Extra cost still planned for the units not made yet. */
  plannedExtraCost: z.string().nullable(),
  cost: z
    .object({
      planned: z.string(),
      /** Materials taken so far, less what came back. */
      materials: z.string(),
      extra: z.string(),
      /** Material cost not in finished goods yet. */
      inProgress: z.string(),
      perUnit: z.string().nullable(),
    })
    .nullable(),
  materials: z.array(
    z.object({ item: refView, unit: z.string(), planned: z.string(), used: z.string(), onHand: z.string(), short: z.string(), recipeId: z.string().uuid().nullable() }),
  ),
  moves: z.array(productionMoveView),
});
export type WorkOrderDetail = z.infer<typeof workOrderDetail>;

/** Takes materials out of stock for the order, or puts unused ones back. */
export const materialMoveBody = z
  .object({
    kind: z.enum(['issue', 'return']),
    date: isoDay,
    note: optionalText(300),
    lines: z.array(z.object({ itemId: requiredId, quantity: positiveQuantity }).strict()).min(1, VALIDATION_CODES.TOO_FEW).max(100, VALIDATION_CODES.TOO_MANY),
  })
  .strict();
export type MaterialMoveBody = z.infer<typeof materialMoveBody>;

export const finishBody = z
  .object({
    date: isoDay,
    /** Good units put into stock. */
    quantity: quantityOrZero,
    /** Units that failed; their cost falls on the good ones. */
    scrapped: quantityOrZero,
    /** Left out by a person who may not see costs: the recipe's own figure is used. */
    extraCost: moneyOrZero.optional(),
    /** Also takes out the materials these units need that were not taken yet. */
    takeMaterials: z.boolean().default(true),
    /** Nothing more will be made on this order. */
    last: z.boolean().default(false),
    /** The batch or serial numbers of the goods made. A batch left out takes the order's own number. */
    lots: lotPicks.optional(),
    /** Scrap worth keeping, for example metal offcuts. */
    byproduct: z.object({ itemId: requiredId, quantity: positiveQuantity, rate: quantityOrZero }).strict().nullable().default(null),
    note: optionalText(300),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (!v.last && Number(v.quantity) === 0 && Number(v.scrapped) === 0) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['quantity'], message: VALIDATION_CODES.TOO_SMALL });
  });
export type FinishBody = z.infer<typeof finishBody>;

export const productionUndoBody = z.object({ reason: recordName(500) }).strict();
export type ProductionUndoBody = z.infer<typeof productionUndoBody>;

export const productionReportQuery = z.object({ from: isoDay, to: isoDay }).refine((v) => v.from <= v.to, { path: ['to'], message: VALIDATION_CODES.DATE_RANGE_INVALID });
export type ProductionReportQuery = z.infer<typeof productionReportQuery>;
export const productionReport = z.object({
  made: z.array(z.object({ item: refView, unit: z.string(), quantity: z.string(), scrapped: z.string(), cost: z.string().nullable(), perUnit: z.string().nullable() })),
  /** Work orders finished in the period: what the recipe called for against what was used. */
  materials: z.array(z.object({ item: refView, unit: z.string(), planned: z.string(), used: z.string(), extra: z.string(), extraCost: z.string().nullable() })),
  /** Material cost sitting in unfinished orders now. */
  inProgress: z.string().nullable(),
});
export type ProductionReport = z.infer<typeof productionReport>;
