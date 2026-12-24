import { z } from 'zod';

import { reportMeta } from './common.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-1705 - cash flow statement, indirect method (Q-ACC-04 A, Q-RPT-03 A). Money is a 2-dp decimal string;
 * positive = cash in, negative = cash out. The mapping of groups to sections lives in the API
 * (`accounting.cash-flow.classification.ts`), only its version is returned here.
 */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, VALIDATION_CODES.DATE_INVALID);
const boolString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

export const cashFlowQuery = z.object({
  dateFrom: isoDate,
  dateTo: isoDate,
  showZero: boolString,
});
export type CashFlowQuery = z.infer<typeof cashFlowQuery>;

export const CASH_FLOW_ROW_KINDS = ['group', 'ledger', 'stock', 'nonCash'] as const;

export const cashFlowRow = z.object({
  kind: z.enum(CASH_FLOW_ROW_KINDS),
  id: z.string(),
  parentId: z.string().nullable(),
  name: z.string(),
  /** Set on computed rows (`stock`): the web and the exports translate it. */
  labelKey: z.string().optional(),
  depth: z.number().int(),
  /** Drill-down: the web opens the ledger statement for this ledger. */
  ledgerId: z.string().uuid().optional(),
  amount: z.string(),
});
export type CashFlowRow = z.infer<typeof cashFlowRow>;

export const cashFlowResponse = z.object({
  meta: reportMeta,
  range: z.object({ dateFrom: isoDate, dateTo: isoDate, fyLabel: z.string() }),
  classificationVersion: z.string(),
  operating: z.object({
    netProfit: z.string(),
    adjustments: z.array(cashFlowRow),
    beforeWorkingCapital: z.string(),
    workingCapital: z.array(cashFlowRow),
    total: z.string(),
  }),
  investing: z.object({ rows: z.array(cashFlowRow), total: z.string() }),
  financing: z.object({ rows: z.array(cashFlowRow), total: z.string() }),
  netChange: z.string(),
  cash: z.object({
    opening: z.string(),
    closing: z.string(),
    ledgers: z.array(z.object({ ledgerId: z.string().uuid(), name: z.string(), opening: z.string(), closing: z.string() })),
  }),
  stock: z.object({ opening: z.string(), closing: z.string(), costMissingCount: z.number().int() }),
  /** `netChange - (cash.closing - cash.opening)`; non-zero is a bug, never hidden. */
  difference: z.string(),
  balanced: z.boolean(),
});
export type CashFlowResponse = z.infer<typeof cashFlowResponse>;
