import { z } from 'zod';

import { cashFlowQuery } from './cash-flow.js';
import { reportMeta } from './common.js';

/**
 * T-6701 - fund flow statement: where long-term money came from, where it went, and what that did to working capital.
 * Built from the same reading of the books as the cash flow statement. Money is a 2-dp decimal string.
 */
export const fundFlowQuery = cashFlowQuery;
export type FundFlowQuery = z.infer<typeof fundFlowQuery>;

const amount = z.string();
export const fundFlowLine = z.object({
  id: z.string(),
  /** The ledger, or empty for a line the screen names itself (`labelKey`). */
  name: z.string(),
  labelKey: z.enum(['profit', 'provisions', 'funds', 'stock']).optional(),
  ledgerId: z.string().uuid().optional(),
  amount,
});
export type FundFlowLine = z.infer<typeof fundFlowLine>;

export const workingCapitalLine = fundFlowLine.omit({ amount: true }).extend({
  side: z.enum(['asset', 'liability']),
  opening: amount,
  closing: amount,
  /** Working capital this line added (below zero: used up). */
  change: amount,
});
export type WorkingCapitalLine = z.infer<typeof workingCapitalLine>;

export const fundFlowResponse = z.object({
  meta: reportMeta,
  range: z.object({ dateFrom: z.string(), dateTo: z.string(), fyLabel: z.string() }),
  /** Profit, with the costs that moved no money put back. */
  operations: z.object({ rows: z.array(fundFlowLine), total: amount }),
  sources: z.object({ rows: z.array(fundFlowLine), total: amount }),
  applications: z.object({ rows: z.array(fundFlowLine), total: amount }),
  /** Sources less applications. */
  net: amount,
  workingCapital: z.object({ rows: z.array(workingCapitalLine), opening: amount, closing: amount, change: amount }),
  /** `net - workingCapital.change`; anything but zero is a fault and is shown, never hidden. */
  difference: amount,
  balanced: z.boolean(),
});
export type FundFlowResponse = z.infer<typeof fundFlowResponse>;
