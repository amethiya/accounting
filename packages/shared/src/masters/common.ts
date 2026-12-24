import { z } from 'zod';

import { listQuery } from '../pagination.js';
import { VALIDATION_CODES, type ValidationCode } from '../validation-codes.js';

/**
 * Request/response fragments shared by all eight Masters resources
 * (T-0301, moved here verbatim by T-0311/WP-A/D5 so `Frontend/web`'s forms
 * derive from the exact same schemas the API validates with —
 * `Backend/api/src/modules/masters/masters.schema.ts` re-exports every name
 * below; no backend import path changes). Per-resource request/response
 * bodies live in `masters/<resource>.ts` in this same directory.
 */

export const masterStatusValue = z.enum(['active', 'inactive']);
export type MasterStatusValue = z.infer<typeof masterStatusValue>;

/**
 * `listQuery` extended with a `status` filter (`active | inactive | all`,
 * default `active`).
 *
 * Default `status=active` is deliberate: these lists back every picker in
 * Sales, Purchase and Expenses, and a deactivated ledger must not appear in
 * a voucher dropdown. A management screen asks for `status=all` explicitly.
 */
export const masterListQuery = listQuery.extend({
  status: z.enum(['active', 'inactive', 'all']).default('active'),
});
export type MasterListQuery = z.infer<typeof masterListQuery>;

/**
 * Body of `PATCH /masters/<r>/:id/status` — the ONLY way to deactivate or
 * reactivate a master. `status` is deliberately absent from every
 * `update<R>Body` schema so it cannot be smuggled through the general
 * PATCH, which only requires `masters.edit` (T-0301 AC 8 — Data-Entry
 * Operator holds `edit`, not `delete`).
 */
export const statusBody = z.object({ status: masterStatusValue });
export type StatusBody = z.infer<typeof statusBody>;

/**
 * Money crosses the wire as a decimal STRING, never a JSON number
 * (HANDOFF §9.7, the 2026-08-23 decision). `NUMERIC(18,2)` columns
 * (`opening_balance`) use `moneyString`; `NUMERIC(18,4)` rate/quantity
 * columns (`sale_rate`, `purchase_rate`, `opening_stock`,
 * `opening_stock_rate`, `reorder_level`, `rate`, `cess_rate`) use
 * `rateString`. Both are regex-only — decimal.js does the arithmetic, Zod
 * only checks the shape is safe to parse.
 */
export const moneyString = z
  .string()
  .regex(/^-?\d{1,16}(\.\d{1,2})?$/, VALIDATION_CODES.MONEY_FORMAT_INVALID);

export const rateString = z
  .string()
  .regex(/^-?\d{1,14}(\.\d{1,4})?$/, VALIDATION_CODES.RATE_FORMAT_INVALID);

/**
 * Q-ACC-01 A (T-0801 WP-0): amounts where the side (Dr/Cr) is explicit, and
 * item rates and quantities, are never negative. A leading `-` is reported as
 * its own code (`MONEY_NEGATIVE` / `RATE_NEGATIVE`) so the message says why,
 * instead of a generic format error. `moneyString` / `rateString` stay for
 * genuinely signed values.
 */
function unsignedDecimal(pattern: RegExp, formatCode: ValidationCode, negativeCode: ValidationCode) {
  return z.string().superRefine((value, ctx) => {
    if (value.startsWith('-')) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: negativeCode });
    } else if (!pattern.test(value)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: formatCode });
    }
  });
}

export const unsignedMoneyString = unsignedDecimal(
  /^\d{1,16}(\.\d{1,2})?$/,
  VALIDATION_CODES.MONEY_FORMAT_INVALID,
  VALIDATION_CODES.MONEY_NEGATIVE,
);

export const unsignedRateString = unsignedDecimal(
  /^\d{1,14}(\.\d{1,4})?$/,
  VALIDATION_CODES.RATE_FORMAT_INVALID,
  VALIDATION_CODES.RATE_NEGATIVE,
);

/** A percentage from zero to `max`. */
export const percentUpTo = (max: number) => unsignedRateString.refine((v) => !(Number(v) > max), { message: VALIDATION_CODES.TOO_LARGE, params: { max } });

/** Fields every masters response shares, spread first in each resource's response object. */
export const masterBaseFields = {
  id: z.string().uuid(),
  status: masterStatusValue,
  isSystem: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
};

/** Debit/credit side of an opening balance — shared by `ledgers` and `parties`. */
export const drCr = z.enum(['dr', 'cr']);
export type DrCr = z.infer<typeof drCr>;
