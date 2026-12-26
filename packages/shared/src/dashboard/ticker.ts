import { z } from 'zod';

/** T-6709 - the moving strip under the top bar. An item the person may not see, or with nothing to say, is left out. */
export const TICKER_KEYS = ['cash', 'bank', 'overdueReceivables', 'overduePayables', 'gstDue', 'tdsDue', 'lowStock'] as const;
export const tickerKey = z.enum(TICKER_KEYS);
export type TickerKey = z.infer<typeof tickerKey>;

export const tickerItem = z.object({
  key: tickerKey,
  amount: z.string().nullable(),
  count: z.number().int().nullable(),
  date: z.string().nullable(),
  /** `late` = its last day has passed, or money is overdue; `soon` = due within a week. */
  state: z.enum(['plain', 'soon', 'late']),
});
export type TickerItem = z.infer<typeof tickerItem>;

/** `enabled: false` when the company has not switched the ticker on; nothing is read then. */
export const tickerView = z.object({ enabled: z.boolean(), items: z.array(tickerItem) });
export type TickerView = z.infer<typeof tickerView>;
