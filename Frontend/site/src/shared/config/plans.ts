/**
 * The plans on the pricing page (Q-WEB-02 A), confirmed by the PO on 2026-12-23: names, prices, per month, GST on top, and
 * what each includes. Typed in here because no public endpoint lists plans: when the app's plan catalogue (M26) changes,
 * change it here too.
 */
export const PLANS = [
  { id: 'silver', rupees: 2000, includes: ['books', 'gst', 'stock', 'statements'] },
  { id: 'gold', rupees: 5000, includes: ['silver', 'budgets', 'approvals', 'groups', 'help', 'roles'] },
] as const;

/** Sold in a plan but not in the app yet: shown as "coming soon". Take a feature out of here once it is built. */
export const COMING_SOON: readonly string[] = ['roles'];

export const PLAN_PERIOD: 'month' | 'year' = 'month';
export const PLAN_TAX: 'excluded' | 'included' = 'excluded';
