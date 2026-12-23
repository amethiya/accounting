export { billStatus, usePlanText } from './planText.js';
export { BillCards, BillFacts, BillStatusChip, StateChip, SubscriptionFacts, UsageList } from './ui.js';

/** Everything under this key changes together: a payment moves the subscription, the bill list and the plan's customer count. */
export const BILLING_KEY = ['billing'] as const;

/** What the acting partner itself pays, on its own page and as the measure of what it may sell. */
export const MY_BILLING_KEY = [...BILLING_KEY, 'mine'] as const;
