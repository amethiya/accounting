import { z } from 'zod';

import { isoDay, optionalDay, optionalText, recordListQuery, recordName, refView } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';
import { quantityString, stockDirection } from './kinds.js';
import { itemTracking } from './tracking.js';

const lotCode = recordName(60);

/** How much of a line belongs to one batch or serial number. */
export const lotPick = z.object({ code: lotCode, expiryOn: isoDay.nullish(), quantity: quantityString }).strict();
export type LotPick = z.infer<typeof lotPick>;
/** Picks on a document line: they may cover less than the line's quantity, never more. */
export const lotPicks = z.array(lotPick).max(1000, VALIDATION_CODES.TOO_MANY);

/** What a document line shows. After posting it holds what really moved, automatic choices included. */
export const lotPickView = z.object({ code: z.string(), expiryOn: z.string().nullable(), quantity: z.string() });
export type LotPickView = z.infer<typeof lotPickView>;

// ------------------------------------------------------------------ lists

export const lotStatus = z.enum(['ok', 'expiring', 'expired']);
export type LotStatus = z.infer<typeof lotStatus>;

export const lotListQuery = recordListQuery.extend({
  /** `in_stock` = anything left; `expiring` = in stock and running out within `days`; `all` includes used up ones. */
  show: z.enum(['in_stock', 'expiring', 'expired', 'all']).default('in_stock'),
  days: z.coerce.number().int().min(1).max(730).default(90),
  itemId: z.string().uuid().optional(),
  godownId: z.string().uuid().optional(),
});
export type LotListQuery = z.infer<typeof lotListQuery>;

const lotItem = z.object({ id: z.string().uuid(), name: z.string(), code: z.string().nullable(), unit: z.string(), tracking: itemTracking });

export const lotView = z.object({
  id: z.string().uuid(),
  code: z.string(),
  item: lotItem,
  madeOn: z.string().nullable(),
  expiryOn: z.string().nullable(),
  /** Days until it expires; negative once it has. */
  daysLeft: z.number().int().nullable(),
  status: lotStatus,
  /** Left now, in all stores or in the store asked for. */
  quantity: z.string(),
});
export type LotView = z.infer<typeof lotView>;

export const lotSummary = z.object({ inStock: z.number().int(), expiring: z.number().int(), expired: z.number().int(), withoutLot: z.number().int() });
export type LotSummary = z.infer<typeof lotSummary>;
export const lotSummaryQuery = z.object({ days: z.coerce.number().int().min(1).max(730).default(90) });

/** One line of a batch's history: where it came from, or who received it. */
export const lotEntryView = z.object({
  date: z.string(),
  direction: stockDirection,
  quantity: z.string(),
  godown: refView,
  /** The movement's kind, or `assigned` when stock already held was given this batch. */
  kind: z.string(),
  source: z.object({ type: z.string(), id: z.string().uuid(), number: z.string().nullable(), party: z.string().nullable() }).nullable(),
  undone: z.boolean(),
});
export type LotEntryView = z.infer<typeof lotEntryView>;

export const lotDetail = lotView.extend({
  version: z.number().int(),
  note: z.string().nullable(),
  godowns: z.array(z.object({ godown: refView, quantity: z.string() })),
  history: z.array(lotEntryView),
});
export type LotDetail = z.infer<typeof lotDetail>;

/** Correcting what was typed. The quantity is never edited: only documents change it. */
export const lotUpdateBody = z.object({ code: lotCode, madeOn: optionalDay, expiryOn: optionalDay, note: optionalText(500), version: z.number().int().min(1) }).strict();
export type LotUpdateBody = z.infer<typeof lotUpdateBody>;

// ---------------------------------------------------------------- pickers

/** The batches of some items that can be chosen on a line. `godownId` narrows the quantities to one store. */
export const lotChoicesQuery = z.object({ itemId: z.string().uuid(), godownId: z.string().uuid().optional() });
export type LotChoicesQuery = z.infer<typeof lotChoicesQuery>;
export const lotChoices = z.object({
  tracking: itemTracking,
  tracksExpiry: z.boolean(),
  lots: z.array(z.object({ code: z.string(), expiryOn: z.string().nullable(), quantity: z.string(), expired: z.boolean() })),
  /** On hand but not yet given a batch or serial number. Below zero when more was sold than was in stock. */
  withoutLot: z.string(),
});
export type LotChoices = z.infer<typeof lotChoices>;

// ------------------------------------------- stock that has no batch yet

export const withoutLotRow = z.object({ item: lotItem, godown: refView, quantity: z.string() });
export type WithoutLotRow = z.infer<typeof withoutLotRow>;
export const withoutLotList = z.object({ rows: z.array(withoutLotRow) });
export type WithoutLotList = z.infer<typeof withoutLotList>;

/**
 * Gives stock already held its batches (`in`), or takes a batch away from stock sold without naming one (`out`).
 * Moves no stock and changes no value.
 */
export const assignLotsBody = z
  .object({ itemId: z.string().uuid(), godownId: z.string().uuid(), direction: stockDirection.default('in'), lots: lotPicks.min(1, VALIDATION_CODES.TOO_FEW) })
  .strict();
export type AssignLotsBody = z.infer<typeof assignLotsBody>;
