import { z } from 'zod';

import { lotPicks, lotPickView } from '../inventory/lots.js';
import { itemTracking } from '../inventory/tracking.js';
import { isoDay, moneyOrZero, optionalDay, optionalId, optionalText, positiveQuantity, quantityOrZero, recordListQuery, recordVersion, refView } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * Job work: material goes to a workshop, is worked on, and comes back as finished goods.
 * `sent`: we send our material to a job worker. It stays our stock, kept in a store of its own while it is away.
 * `received`: a customer sends us their material. It is never our stock, so only its quantity is followed.
 */
export const JOB_SIDES = ['sent', 'received'] as const;
export const jobSide = z.enum(JOB_SIDES);
export type JobSide = z.infer<typeof jobSide>;
export const JOB_STATUSES = ['planned', 'in_progress', 'done', 'cancelled'] as const;
export const jobStatus = z.enum(JOB_STATUSES);
export type JobStatus = z.infer<typeof jobStatus>;

/** Material goes to whoever works on it, unused material goes back, and (received only) finished goods go to the customer. */
export const JOB_GOODS_KINDS = ['material', 'return', 'deliver'] as const;
export const jobMoveKind = z.enum([...JOB_GOODS_KINDS, 'finish']);
export type JobMoveKind = z.infer<typeof jobMoveKind>;

/** Goods must be back within this many years of being sent, or tax falls due on them (CGST Act, section 143). */
export const JOB_RETURN_YEARS = 1;

const requiredId = z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).uuid(VALIDATION_CODES.REQUIRED);
const lines = <T extends z.ZodTypeAny>(line: T) => z.array(line).max(100, VALIDATION_CODES.TOO_MANY);

// ------------------------------------------------------------------ orders

export const jobOrderBody = z
  .object({
    side: jobSide,
    /** The job worker, or the customer whose material it is. */
    partyId: requiredId,
    /** What comes out of the work. */
    itemId: requiredId,
    quantity: positiveQuantity,
    /** Charge for one finished unit, before tax. Left out by a person who may not see costs. */
    rate: moneyOrZero.optional(),
    dueOn: optionalDay,
    /** Where our material is taken from, and where finished goods are kept; the default store when left out. */
    fromGodownId: optionalId,
    toGodownId: optionalId,
    notes: optionalText(1000),
    materials: lines(z.object({ itemId: requiredId, quantity: positiveQuantity }).strict()).min(1, VALIDATION_CODES.TOO_FEW),
  })
  .strict();
export type JobOrderBody = z.infer<typeof jobOrderBody>;
export const jobOrderUpdateBody = jobOrderBody.extend({ version: recordVersion });
export type JobOrderUpdateBody = z.infer<typeof jobOrderUpdateBody>;
export const jobOrderListQuery = recordListQuery.extend({
  side: z.enum([...JOB_SIDES, 'all']).default('all'),
  status: z.enum([...JOB_STATUSES, 'open', 'all']).default('open'),
});
export type JobOrderListQuery = z.infer<typeof jobOrderListQuery>;

export const jobOrderView = z.object({
  id: z.string().uuid(),
  code: z.string(),
  side: jobSide,
  party: refView,
  item: refView,
  unit: z.string(),
  quantity: z.string(),
  finished: z.string(),
  status: jobStatus,
  dueOn: z.string().nullable(),
  late: z.boolean(),
  version: z.number(),
});
export type JobOrderView = z.infer<typeof jobOrderView>;

export const jobMoveView = z.object({
  id: z.string().uuid(),
  kind: jobMoveKind,
  date: z.string(),
  /** Our delivery challan, when goods left our premises on this step. */
  challanNumber: z.string().nullable(),
  /** The other side's challan number, when they sent one. */
  reference: z.string().nullable(),
  note: z.string().nullable(),
  charge: z.string().nullable(),
  /** The newest step can be undone; earlier ones only after it. */
  latest: z.boolean(),
  lines: z.array(
    z.object({
      /** `own`: our own material used on a customer's job. */
      role: z.enum(['material', 'product', 'own']),
      item: refView,
      unit: z.string(),
      quantity: z.string(),
      lost: z.string(),
      unitCost: z.string().nullable(),
      lots: z.array(lotPickView),
    }),
  ),
});
export type JobMoveView = z.infer<typeof jobMoveView>;

export const jobOrderDetail = jobOrderView.extend({
  rate: z.string().nullable(),
  fromGodownId: z.string().uuid().nullable(),
  toGodownId: z.string().uuid().nullable(),
  /** The store our material sits in while a job worker has it; null until something was sent. */
  awayGodownId: z.string().uuid().nullable(),
  notes: z.string().nullable(),
  cancelReason: z.string().nullable(),
  /** Batch, serial or neither, for the finished item. */
  tracking: itemTracking,
  tracksExpiry: z.boolean(),
  /** Finished goods a customer has taken, and those still with us (received side). */
  delivered: z.string(),
  ready: z.string(),
  materials: z.array(
    z.object({
      item: refView,
      unit: z.string(),
      tracking: itemTracking,
      planned: z.string(),
      given: z.string(),
      used: z.string(),
      lost: z.string(),
      returned: z.string(),
      /** Given and not accounted for yet. */
      out: z.string(),
      onHand: z.string(),
    }),
  ),
  cost: z.object({ materials: z.string(), charge: z.string(), perUnit: z.string().nullable() }).nullable(),
  moves: z.array(jobMoveView),
});
export type JobOrderDetail = z.infer<typeof jobOrderDetail>;

// ------------------------------------------------------------------ steps

const stepFields = { date: isoDay, reference: optionalText(40), note: optionalText(300) };
export const jobGoodsBody = z
  .object({
    kind: z.enum(JOB_GOODS_KINDS),
    ...stepFields,
    lines: lines(z.object({ itemId: requiredId, quantity: positiveQuantity, lots: lotPicks.optional() }).strict()).min(1, VALIDATION_CODES.TOO_FEW),
  })
  .strict();
export type JobGoodsBody = z.infer<typeof jobGoodsBody>;

export const jobFinishBody = z
  .object({
    ...stepFields,
    /** Good finished units. */
    quantity: quantityOrZero,
    /** The batch or serial numbers of the finished units. A batch left out takes the job's own number. */
    lots: lotPicks.optional(),
    /** Work charge for these units, before tax; the order's rate times the quantity when left out. */
    charge: moneyOrZero.optional(),
    /** Material that went into them, and material lost or spoiled on the way. */
    used: lines(z.object({ itemId: requiredId, quantity: quantityOrZero, lost: quantityOrZero }).strict()).default([]),
    /** Our own material used on a customer's job. */
    own: lines(z.object({ itemId: requiredId, quantity: positiveQuantity, lots: lotPicks.optional() }).strict()).default([]),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (Number(v.quantity) === 0 && !v.used.some((l) => Number(l.lost) > 0)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['quantity'], message: VALIDATION_CODES.TOO_SMALL });
  });
export type JobFinishBody = z.infer<typeof jobFinishBody>;

// ------------------------------------------------------------------ papers and reports

const party = z.object({ name: z.string(), address: z.string(), gstin: z.string().nullable(), stateCode: z.string().nullable() });
export const jobChallan = z.object({
  number: z.string(),
  date: z.string(),
  side: jobSide,
  kind: z.enum(JOB_GOODS_KINDS),
  orderCode: z.string(),
  from: party,
  to: party,
  note: z.string().nullable(),
  lines: z.array(z.object({ name: z.string(), hsnCode: z.string().nullable(), unit: z.string(), quantity: z.string(), lots: z.array(lotPickView), value: z.string().nullable() })),
  /** Null when the goods are not ours or the reader may not see costs. */
  total: z.string().nullable(),
});
export type JobChallan = z.infer<typeof jobChallan>;

export const jobOutQuery = z.object({ side: jobSide.default('sent') });
export type JobOutQuery = z.infer<typeof jobOutQuery>;
export const jobOutList = z.object({
  rows: z.array(
    z.object({
      order: z.object({ id: z.string().uuid(), code: z.string() }),
      party: refView,
      item: refView,
      unit: z.string(),
      quantity: z.string(),
      /** When the oldest of these goods was sent, and the last day for them to come back. */
      since: z.string(),
      returnBy: z.string(),
      daysLeft: z.number().int(),
      value: z.string().nullable(),
    }),
  ),
  totalValue: z.string().nullable(),
});
export type JobOutList = z.infer<typeof jobOutList>;

export const jobRegisterQuery = z
  .object({ side: jobSide.default('sent'), from: isoDay, to: isoDay })
  .refine((v) => v.from <= v.to, { path: ['to'], message: VALIDATION_CODES.DATE_RANGE_INVALID });
export type JobRegisterQuery = z.infer<typeof jobRegisterQuery>;
export const jobRegister = z.object({
  rows: z.array(
    z.object({
      id: z.string().uuid(),
      date: z.string(),
      kind: jobMoveKind,
      role: z.enum(['material', 'product', 'own']),
      challanNumber: z.string().nullable(),
      reference: z.string().nullable(),
      order: z.object({ id: z.string().uuid(), code: z.string() }),
      party: refView,
      item: refView,
      unit: z.string(),
      quantity: z.string(),
      lost: z.string(),
    }),
  ),
});
export type JobRegister = z.infer<typeof jobRegister>;
