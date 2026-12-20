import type { LedgerNature } from '@books/shared';

import { enumLabel } from '../../../shared/i18n/index.js';
import type { MastersT } from '../../../shared/i18n/index.js';
import type { BadgeVariant } from '../../../shared/ui/index.js';

const NATURES: readonly LedgerNature[] = ['asset', 'liability', 'income', 'expense'];

export function natureOptions(t: MastersT): { value: LedgerNature; label: string }[] {
  return NATURES.map((value) => ({ value, label: enumLabel(t, 'ledgerNature', value) }));
}

/** Neutral/info tones only (T-4014 D6) — nature isn't a status, so it never borrows `success`/`warning`/`danger`. */
export const NATURE_BADGE_VARIANT: Record<LedgerNature, BadgeVariant> = {
  asset: 'info',
  liability: 'neutral',
  income: 'info',
  expense: 'neutral',
};
