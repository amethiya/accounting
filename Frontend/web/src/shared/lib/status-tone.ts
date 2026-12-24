import type { StatusChipTone } from '../ui/index.js';

/**
 * One tone per meaning, identical everywhere (design system section 7). Each domain lists the
 * statuses that already exist in `@books/shared`; anything unknown resolves to `neutral` (fail quiet,
 * never a misleading colour). Later area tickets call `statusTone(domain, status)` and may extend a
 * domain additively. Domain keys are structural, not user text.
 */
const TONES = {
  // Review engine (`REVIEW_STATES`) and the practice queue.
  review: {
    draft: 'neutral',
    submitted: 'info',
    returned: 'warning',
    approved: 'success',
    posted: 'success',
    discarded: 'neutral',
    voided: 'danger',
    decided: 'success',
  },
  sales: {
    draft: 'neutral',
    pending_review: 'info',
    returned: 'warning',
    issued: 'primary',
    posted: 'success',
    discarded: 'neutral',
    voided: 'danger',
  },
  // Outcome / fulfilment word of a quotation, proforma, order or challan (T-1312 derived status).
  salesDerived: {
    open: 'info',
    accepted: 'success',
    declined: 'danger',
    expired: 'warning',
    converted: 'success',
    partial: 'warning',
    fulfilled: 'success',
    closed: 'neutral',
    pending: 'neutral',
    invoiced: 'success',
  },
  purchase: {
    draft: 'neutral',
    pending_review: 'info',
    returned: 'warning',
    issued: 'primary',
    posted: 'success',
    discarded: 'neutral',
    voided: 'danger',
  },
  // Billing state of a purchase order (T-1404 D4).
  purchaseDerived: { open: 'info', partial: 'warning', billed: 'success', closed: 'neutral' },
  // Input tax credit treatment of a purchase line (T-4008).
  itc: { eligible: 'success', ineligible: 'warning', reversal: 'info' },
  expense: { draft: 'neutral', pending_review: 'info', returned: 'warning', posted: 'success', discarded: 'neutral', voided: 'danger' },
  // Receipt extraction (T-4009): reading is info, read is success, failed is danger, a receipt already used by an expense is neutral.
  receipt: { queued: 'info', processing: 'info', extracted: 'success', failed: 'danger', used: 'neutral' },
  banking: { draft: 'neutral', pending_review: 'info', returned: 'warning', posted: 'success', bounced: 'danger', discarded: 'neutral', voided: 'danger' },
  inventory: { draft: 'neutral', posted: 'success', discarded: 'neutral', voided: 'danger' },
  voucher: { draft: 'neutral', posted: 'success', voided: 'danger', discarded: 'neutral' },
  statement: {
    queued: 'info',
    processing: 'info',
    needs_mapping: 'warning',
    parsed: 'success',
    failed: 'danger',
    discarded: 'neutral',
  },
  // Review state of a statement transaction (T-4011): posted to books, assigned to a party, still to assign.
  statementTxn: { posted: 'success', assigned: 'info', unassigned: 'warning' },
  // Money owed on a document.
  settlement: { unpaid: 'warning', partly_paid: 'warning', paid: 'success', credit: 'info' },
  cheque: {
    post_dated: 'warning',
    due: 'warning',
    pending: 'info',
    presented: 'info',
    cleared: 'success',
    bounced: 'danger',
    cancelled: 'neutral',
  },
  // Godown (T-4012): active success, inactive neutral.
  godown: { active: 'success', inactive: 'neutral' },
  recurring: { active: 'success', paused: 'warning', ended: 'neutral' },
  // Practice engagement with a client (T-4015): active success, ended neutral, revoked warning (the client withdrew access).
  engagement: { active: 'success', ended: 'neutral', revoked: 'warning' },
} as const satisfies Record<string, Record<string, StatusChipTone>>;

export type StatusDomain = keyof typeof TONES;

export function statusTone(domain: StatusDomain, status: string): StatusChipTone {
  const table: Record<string, StatusChipTone> = TONES[domain];
  return table[status] ?? 'neutral';
}
