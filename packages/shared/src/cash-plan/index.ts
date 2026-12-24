import { z } from 'zod';

import { isoDay, moneyOrZero, optionalDay, positiveMoney, recordName, recordVersion } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** Cash in the next 90 days: money in the bank today, plus what is due in, less what is due out. Plain arithmetic, no guessing. */
export const CASH_PLAN_DAYS = 90;

export const cashDirection = z.enum(['in', 'out']);
export type CashDirection = z.infer<typeof cashDirection>;
export const cashRepeat = z.enum(['once', 'week', 'month', 'quarter', 'year']);
export type CashRepeat = z.infer<typeof cashRepeat>;

const itemFields = {
  name: recordName(120),
  direction: cashDirection,
  amount: positiveMoney,
  repeat: cashRepeat,
  /** The first or next day the money moves. */
  startsOn: isoDay,
  endsOn: optionalDay,
};
const inOrder = (v: { startsOn: string; endsOn: string | null }, ctx: z.RefinementCtx) => {
  if (v.endsOn !== null && v.endsOn < v.startsOn) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['endsOn'], message: VALIDATION_CODES.DATE_RANGE_INVALID });
};
export const cashItemBody = z.object(itemFields).strict().superRefine(inOrder);
export type CashItemBody = z.infer<typeof cashItemBody>;
export const cashItemUpdateBody = z
  .object({ ...itemFields, version: recordVersion })
  .strict()
  .superRefine(inOrder);
export type CashItemUpdateBody = z.infer<typeof cashItemUpdateBody>;
export const cashItemView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  direction: cashDirection,
  amount: z.string(),
  repeat: cashRepeat,
  startsOn: z.string(),
  endsOn: z.string().nullable(),
  /** The next day it counts; `null` when it is over. */
  nextOn: z.string().nullable(),
  version: z.number().int(),
});
export type CashItemView = z.infer<typeof cashItemView>;
export const cashItemList = z.object({ items: z.array(cashItemView) });
export type CashItemList = z.infer<typeof cashItemList>;

export const cashPlanSettingsBody = z
  .object({
    /** Warn when the balance would go below this. */
    minBalance: moneyOrZero,
    /** Customers usually pay this many days after the due date. */
    customerDelayDays: z.number({ invalid_type_error: VALIDATION_CODES.REQUIRED }).int().min(0, VALIDATION_CODES.TOO_SMALL).max(90, VALIDATION_CODES.TOO_LARGE),
    warn: z.boolean(),
    /** 0 when nothing was saved yet. */
    version: z.number().int().min(0),
  })
  .strict();
export type CashPlanSettingsBody = z.infer<typeof cashPlanSettingsBody>;
export const cashPlanSettingsView = z.object({ minBalance: z.string(), customerDelayDays: z.number().int(), warn: z.boolean(), version: z.number().int() });
export type CashPlanSettingsView = z.infer<typeof cashPlanSettingsView>;

export const cashEntryKind = z.enum(['customer', 'bill', 'expense', 'loan', 'recurring', 'planned']);
export type CashEntryKind = z.infer<typeof cashEntryKind>;
export const cashEntryView = z.object({
  date: z.string(),
  kind: cashEntryKind,
  direction: cashDirection,
  /** Party, loan or item name. */
  name: z.string(),
  /** Bill or invoice number. */
  number: z.string().nullable(),
  /** The invoice, bill, expense, loan, repeating expense or planned item. */
  refId: z.string().uuid(),
  amount: z.string(),
  /** Its own day has passed, so it is counted today. */
  late: z.boolean(),
});
export type CashEntryView = z.infer<typeof cashEntryView>;

export const cashPlanDay = z.object({ date: z.string(), in: z.string(), out: z.string(), balance: z.string() });
export type CashPlanDay = z.infer<typeof cashPlanDay>;
export const cashPlanWeek = z.object({ from: z.string(), to: z.string(), in: z.string(), out: z.string(), balance: z.string() });
export type CashPlanWeek = z.infer<typeof cashPlanWeek>;

export const cashPlanView = z.object({
  today: z.string(),
  until: z.string(),
  /** Money in the bank and in cash today, by the books. */
  opening: z.string(),
  closing: z.string(),
  totalIn: z.string(),
  totalOut: z.string(),
  lowest: z.object({ date: z.string(), balance: z.string() }),
  /** The first day the balance is under the limit. */
  firstBelow: z.object({ date: z.string(), balance: z.string() }).nullable(),
  /** Customer invoices already later than expected: shown, never counted. */
  lateFromCustomers: z.object({ count: z.number().int(), amount: z.string() }),
  settings: cashPlanSettingsView,
  days: z.array(cashPlanDay),
  weeks: z.array(cashPlanWeek),
  entries: z.array(cashEntryView),
});
export type CashPlanView = z.infer<typeof cashPlanView>;
