import { z } from 'zod';

import { MANUAL_VOUCHER_TYPE_ENUM, voucherInputBody, voucherLineView, voucherStatus } from './vouchers.js';
import { isoDay, optionalDay, recordListQuery, recordVersion } from '../module-common/index.js';
import { paginated } from '../pagination.js';

/**
 * T-6504: a memo entry is a note of an entry that may happen (a cheque not yet given, a price still being argued). It has
 * the lines of a voucher, but it is not in the books: no report, balance or number series knows of it. Putting it in the
 * books makes a draft voucher from it.
 */
export const MEMO_STATUSES = ['open', 'in_books', 'cancelled'] as const;
export const memoStatus = z.enum(MEMO_STATUSES);
export type MemoStatus = z.infer<typeof memoStatus>;

export const memoBody = voucherInputBody.extend({ type: MANUAL_VOUCHER_TYPE_ENUM, remindOn: optionalDay }).strict();
export type MemoBody = z.infer<typeof memoBody>;
export const memoUpdateBody = memoBody.extend({ version: recordVersion });
export type MemoUpdateBody = z.infer<typeof memoUpdateBody>;
/** The day the entry goes into the books, which is seldom the day the memo was written. */
export const memoConvertBody = z.object({ version: recordVersion, date: isoDay }).strict();
export type MemoConvertBody = z.infer<typeof memoConvertBody>;

export const memoSummary = z.object({
  id: z.string().uuid(),
  code: z.string(),
  type: MANUAL_VOUCHER_TYPE_ENUM,
  status: memoStatus,
  date: z.string(),
  remindOn: z.string().nullable(),
  narration: z.string().nullable(),
  reference: z.string().nullable(),
  amount: z.string(),
  voucher: z.object({ id: z.string().uuid(), number: z.string().nullable(), status: voucherStatus }).nullable(),
  version: z.number().int(),
});
export type MemoSummary = z.infer<typeof memoSummary>;
export const memoDetail = memoSummary.extend({ referenceDate: z.string().nullable(), lines: z.array(voucherLineView) });
export type MemoDetail = z.infer<typeof memoDetail>;

export const memoListQuery = recordListQuery.extend({ status: memoStatus.optional() });
export type MemoListQuery = z.infer<typeof memoListQuery>;
export const memoListResponse = paginated(memoSummary);
export type MemoListResponse = z.infer<typeof memoListResponse>;
