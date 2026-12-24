import type { ChequeRegisterStatus } from '@books/shared';

/**
 * T-1606 D2: the derived cheque status, in one place. Never stored. The SQL twin in `banking.cheques.repository.ts`
 * (`STATUS_SQL`) must say the same thing; it exists only so the register can filter, count and page in the database.
 *
 * Q-BNK-05 (built on the recommended option): a draft cheque is `post_dated` while its cheque date is in the future and
 * `due` once the date has come (the PDC due list). Nothing posts automatically (HANDOFF section 9.4).
 */
export interface ChequeStatusInput {
  status: 'draft' | 'posted' | 'bounced' | 'discarded' | 'voided';
  chequeDate: string | null;
  presentedOn: string | null;
}

export function deriveChequeStatus(h: ChequeStatusInput, today: string, cleared: boolean): ChequeRegisterStatus {
  if (h.status === 'voided' || h.status === 'discarded') return 'cancelled';
  if (h.status === 'bounced') return 'bounced';
  if (h.status === 'draft') return h.chequeDate !== null && h.chequeDate > today ? 'post_dated' : 'due';
  if (cleared) return 'cleared';
  return h.presentedOn ? 'presented' : 'pending';
}
