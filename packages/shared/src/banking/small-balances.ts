import { z } from 'zod';

import { unsignedMoneyString } from '../masters/common.js';

/**
 * T-5503 - clearing small balances: the few rupees left on invoices, bills and expenses that were otherwise settled.
 * One journal for each customer or supplier, set against the documents it clears. GST does not change.
 */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'DATE_INVALID');
const uuid = z.string().uuid();
const targetType = z.enum(['sales_invoice', 'purchase_bill', 'expense']);

/** Above this it is not a leftover; settle it on the document itself. */
export const SMALL_BALANCE_MAX = '1000.00';
export const SMALL_BALANCE_ITEMS_MAX = 200;

export const SMALL_BALANCE_SIDES = ['customers', 'suppliers'] as const;
export const smallBalanceSide = z.enum(SMALL_BALANCE_SIDES);
export type SmallBalanceSide = (typeof SMALL_BALANCE_SIDES)[number];

const limit = unsignedMoneyString.refine((v) => Number(v) > 0 && Number(v) <= Number(SMALL_BALANCE_MAX), 'FORMAT_INVALID');

export const smallBalancesQuery = z.object({ side: smallBalanceSide, upTo: limit.default('10') });
export type SmallBalancesQuery = z.infer<typeof smallBalancesQuery>;

export const smallBalanceItem = z.object({
  targetType,
  targetId: uuid,
  number: z.string(),
  date: day,
  partyId: uuid,
  partyName: z.string(),
  total: z.string(),
  balance: z.string(),
});
export type SmallBalanceItem = z.infer<typeof smallBalanceItem>;

/** draft: waiting for approval. waiting: approved, not yet set against its documents. done: cleared. */
export const SMALL_BALANCE_STATES = ['draft', 'waiting', 'done', 'cancelled'] as const;
export const smallBalanceWriteOff = z.object({
  id: uuid,
  side: smallBalanceSide,
  partyName: z.string(),
  date: day,
  amount: z.string(),
  ledgerName: z.string(),
  documents: z.array(z.string()),
  state: z.enum(SMALL_BALANCE_STATES),
  voucherId: uuid,
  voucherNumber: z.string().nullable(),
});
export type SmallBalanceWriteOff = z.infer<typeof smallBalanceWriteOff>;

export const smallBalancesResponse = z.object({
  items: z.array(smallBalanceItem),
  total: z.string(),
  /** The newest write-offs of this side. */
  recent: z.array(smallBalanceWriteOff),
  /** This person may post; otherwise drafts go to whoever approves vouchers. */
  canPost: z.boolean(),
});
export type SmallBalancesResponse = z.infer<typeof smallBalancesResponse>;

export const writeOffSmallBalancesBody = z.object({
  clientRef: uuid,
  side: smallBalanceSide,
  date: day,
  /** Where the difference goes. Absent = Discount Allowed (customers) or Discount Received (suppliers). */
  ledgerId: uuid.optional(),
  /** `balance` is what the person saw; a document that changed since is refused. */
  items: z.array(z.object({ targetType, targetId: uuid, balance: unsignedMoneyString })).min(1).max(SMALL_BALANCE_ITEMS_MAX),
  post: z.boolean(),
  confirmed: z.literal(true),
});
export type WriteOffSmallBalancesBody = z.infer<typeof writeOffSmallBalancesBody>;

export const writeOffSmallBalancesResult = z.object({ writeOffs: z.array(smallBalanceWriteOff), total: z.string(), documents: z.number().int() });
export type WriteOffSmallBalancesResult = z.infer<typeof writeOffSmallBalancesResult>;

export const smallBalanceIdParams = z.object({ id: uuid });
export const cancelSmallBalanceBody = z.object({ reason: z.string().trim().min(3).max(500) });
export type CancelSmallBalanceBody = z.infer<typeof cancelSmallBalanceBody>;
export const smallBalanceResult = z.object({ writeOff: smallBalanceWriteOff });
