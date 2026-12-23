import { z } from 'zod';

import { unsignedMoneyString, unsignedRateString } from '../masters/common.js';
import { listQuery } from '../pagination.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** Small field rules the specialist modules share, so a blank, a date or a percentage is judged the same everywhere. */
export const recordName = (max = 120) => z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).trim().min(1, VALIDATION_CODES.REQUIRED).max(max, VALIDATION_CODES.TOO_LONG);
export const optionalText = (max = 500) => z.string().trim().max(max, VALIDATION_CODES.TOO_LONG).nullable().default(null);
/** Digits with an optional leading +; spaces, dashes and brackets are how people write them, so they are allowed. */
export const optionalPhone = optionalText(30).refine((v) => !v || /^\+?\d{6,15}$/.test(v.replace(/[\s()-]/g, '')), VALIDATION_CODES.PHONE_INVALID);
export const optionalId = z.string().uuid().nullable().default(null);

function isRealDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
export const isoDay = z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).refine(isRealDay, VALIDATION_CODES.DATE_INVALID);
export const optionalDay = isoDay.nullable().default(null);
/** `YYYY-MM`. */
export const isoMonth = z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).regex(/^\d{4}-(0[1-9]|1[0-2])$/, VALIDATION_CODES.DATE_INVALID);

export const positiveMoney = z
  .string({ invalid_type_error: VALIDATION_CODES.REQUIRED })
  .pipe(unsignedMoneyString)
  .refine((v) => Number(v) > 0, VALIDATION_CODES.TOO_SMALL);
export const positiveQuantity = z
  .string({ invalid_type_error: VALIDATION_CODES.REQUIRED })
  .pipe(unsignedRateString)
  .refine((v) => Number(v) > 0, VALIDATION_CODES.TOO_SMALL);
/** Blank counts as zero. */
export const moneyOrZero = unsignedMoneyString.nullable().default('0').transform((v) => v ?? '0');
export const quantityOrZero = unsignedRateString.nullable().default('0').transform((v) => v ?? '0');
export const percentString = z
  .string({ invalid_type_error: VALIDATION_CODES.REQUIRED })
  .pipe(unsignedRateString)
  .refine((v) => Number(v) <= 100, { message: VALIDATION_CODES.TOO_LARGE, params: { max: 100 } });
export const optionalPercent = percentString.nullable().default(null);

export const recordIdParams = z.object({ id: z.string().uuid() });
export const recordVersion = z.number().int().min(1);
/** A reason and the version the caller saw: undo, cancel, void. */
export const reasonBody = z.object({ reason: recordName(500), version: recordVersion }).strict();
export type ReasonBody = z.infer<typeof reasonBody>;
export const versionBody = z.object({ version: recordVersion }).strict();
export type VersionBody = z.infer<typeof versionBody>;

export const refView = z.object({ id: z.string().uuid(), name: z.string() });
export type RefView = z.infer<typeof refView>;
export const activeStatus = z.enum(['active', 'inactive']);
export type ActiveStatus = z.infer<typeof activeStatus>;
export const recordListQuery = listQuery.pick({ page: true, pageSize: true, search: true });
export type RecordListQuery = z.infer<typeof recordListQuery>;
