import { z } from 'zod';

import { chequeListQuery } from '../banking/cheques.js';
import { isoDateString } from '../inventory/kinds.js';

/**
 * T-1709 - parameters of the two banking report exports. BRS: one bank account and an as-of date (default today).
 * Cheque register: the same filters as `GET /banking/cheques` (T-1606 #1) without paging or sorting; the export
 * always lists every matching row in cheque-date order.
 */
export const brsReportParams = z
  .object({
    bankAccountId: z.string().uuid(),
    asOf: isoDateString.optional(),
  })
  .strict();
export type BrsReportParams = z.infer<typeof brsReportParams>;

export const chequeRegisterReportParams = chequeListQuery.omit({ page: true, pageSize: true, sort: true, order: true }).strict();
export type ChequeRegisterReportParams = z.infer<typeof chequeRegisterReportParams>;
