import { z } from 'zod';

import { isoDay, optionalDay, recordListQuery } from '../module-common/index.js';
import { paginated } from '../pagination.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * Paying micro and small suppliers in time. MSMED Act 2006, section 15: within 15 days of accepting the goods or services,
 * or by the day agreed in writing, never more than 45 days. Income-tax Act 2025, section 37(2)(g): an amount paid later
 * than that is an expense only in the year it is paid. Medium businesses and traders are outside the rule.
 */
export const SMALL_SUPPLIER_DAYS_NO_AGREEMENT = 15;
export const SMALL_SUPPLIER_DAYS_MAX = 45;
/** A bill counts as "due soon" this many days before its last day. */
export const SMALL_SUPPLIER_SOON_DAYS = 7;

export const enterpriseSize = z.enum(['micro', 'small', 'medium', 'none']);
export type EnterpriseSize = z.infer<typeof enterpriseSize>;

/** The days allowed for one supplier; `null` when the rule does not cover them. */
export function smallSupplierDays(s: { size: EnterpriseSize; isTrader: boolean; agreedDays: number | null }): number | null {
  if ((s.size !== 'micro' && s.size !== 'small') || s.isTrader) return null;
  return s.agreedDays === null ? SMALL_SUPPLIER_DAYS_NO_AGREEMENT : Math.min(s.agreedDays, SMALL_SUPPLIER_DAYS_MAX);
}

const udyamNumber = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/, VALIDATION_CODES.FORMAT_INVALID)
  .nullable()
  .default(null);

export const smallSupplierBody = z
  .object({
    size: enterpriseSize,
    udyamNumber,
    /** Buys and resells: registered as a small business, but outside the payment rule. */
    isTrader: z.boolean().default(false),
    /** Days agreed in writing; blank means there is no written agreement. */
    agreedDays: z.number({ invalid_type_error: VALIDATION_CODES.REQUIRED }).int().min(1, VALIDATION_CODES.TOO_SMALL).max(365, VALIDATION_CODES.TOO_LARGE).nullable().default(null),
    /** When the certificate was last looked at. */
    checkedOn: optionalDay,
    /** The version the caller saw; 0 when nothing was recorded for this supplier yet. */
    version: z.number().int().min(0),
  })
  .strict()
  .superRefine((v, ctx) => {
    if ((v.size === 'micro' || v.size === 'small') && !v.udyamNumber) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['udyamNumber'], message: VALIDATION_CODES.REQUIRED });
  });
export type SmallSupplierBody = z.infer<typeof smallSupplierBody>;

export const smallSupplierView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  /** `null` = nobody has asked this supplier yet. */
  size: enterpriseSize.nullable(),
  udyamNumber: z.string().nullable(),
  isTrader: z.boolean(),
  agreedDays: z.number().int().nullable(),
  /** Days allowed to pay; `null` when the rule does not cover the supplier. */
  daysAllowed: z.number().int().nullable(),
  checkedOn: z.string().nullable(),
  version: z.number().int(),
});
export type SmallSupplierView = z.infer<typeof smallSupplierView>;

export const smallSupplierListQuery = recordListQuery.extend({ show: z.enum(['all', 'covered', 'not_asked']).default('all') });
export type SmallSupplierListQuery = z.infer<typeof smallSupplierListQuery>;
export const smallSupplierListResponse = paginated(smallSupplierView);

export const smallBillState = z.enum(['late', 'soon', 'later']);
export type SmallBillState = z.infer<typeof smallBillState>;
export const smallBillType = z.enum(['purchase_bill', 'expense']);

export const smallBillView = z.object({
  /** The bill or expense. */
  id: z.string().uuid(),
  type: smallBillType,
  number: z.string().nullable(),
  supplier: z.object({ id: z.string().uuid(), name: z.string() }),
  size: enterpriseSize,
  billDate: z.string(),
  /** The day the count starts: the bill date unless the day the goods or services were accepted was entered. */
  countedFrom: z.string(),
  acceptedOn: z.string().nullable(),
  daysAllowed: z.number().int(),
  /** The last day to pay. */
  payBy: z.string(),
  /** Below zero when late. */
  daysLeft: z.number().int(),
  balance: z.string(),
  state: smallBillState,
});
export type SmallBillView = z.infer<typeof smallBillView>;

export const smallBillListQuery = recordListQuery.extend({ show: z.enum(['all', 'late', 'soon']).default('all') });
export type SmallBillListQuery = z.infer<typeof smallBillListQuery>;
export const smallBillListResponse = paginated(smallBillView);

const countAmount = z.object({ count: z.number().int(), amount: z.string() });
export const smallSupplierSummary = z.object({
  today: z.string(),
  late: countAmount,
  soon: countAmount,
  /** Unpaid bills whose last day falls on or before the end of the financial year, late ones included. */
  byYearEnd: countAmount,
  yearEnd: z.string(),
  /** Suppliers with unpaid bills whose status nobody has recorded. */
  notAsked: z.number().int(),
});
export type SmallSupplierSummary = z.infer<typeof smallSupplierSummary>;

export const smallBillParams = z.object({ type: smallBillType, id: z.string().uuid() });
export type SmallBillParams = z.infer<typeof smallBillParams>;
/** Blank goes back to the bill date. */
export const smallBillAcceptedBody = z.object({ acceptedOn: isoDay.nullable() }).strict();
export type SmallBillAcceptedBody = z.infer<typeof smallBillAcceptedBody>;
