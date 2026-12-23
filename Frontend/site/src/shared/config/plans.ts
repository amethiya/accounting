/**
 * What the pricing page shows (Q-WEB-02 B: tiers without prices until prices are set). When the plan catalogue (M26) has
 * prices, give each entry a `price`; the page then shows it in place of "Ask for a price".
 */
export interface PlanCard {
  id: 'business' | 'practice' | 'partner';
  /** Rupees with GST treatment already worded, e.g. from the catalogue. `null` means not set yet. */
  price: string | null;
}

export const PLAN_CARDS: PlanCard[] = [
  { id: 'business', price: null },
  { id: 'practice', price: null },
  { id: 'partner', price: null },
];
