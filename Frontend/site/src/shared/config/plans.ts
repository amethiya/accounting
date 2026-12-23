/**
 * The plans on the pricing page (Q-WEB-02 A, prices chosen by the PO on 2026-12-23). Typed in here because no public
 * endpoint lists plans: when a price changes in the app's plan catalogue (M26), change it here too.
 */
export const PLANS = [
  { id: 'silver', rupees: 1000 },
  { id: 'gold', rupees: 2500 },
  { id: 'diamond', rupees: 5000 },
] as const;

/** How every price above is meant. Both are assumptions until the PO confirms them; the page's wording follows them. */
export const PLAN_PERIOD: 'month' | 'year' = 'month';
export const PLAN_TAX: 'excluded' | 'included' = 'excluded';
