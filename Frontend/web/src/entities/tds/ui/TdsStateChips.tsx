import type { TdsDepositState, TdsEntryState } from '@books/shared';

import { useTdsTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipTone } from '../../../shared/ui/index.js';

const ENTRY_TONE: Record<TdsEntryState, StatusChipTone> = { draft: 'neutral', recorded: 'warning', depositing: 'info', deposited: 'success', cancelled: 'neutral' };
const DEPOSIT_TONE: Record<TdsDepositState, StatusChipTone> = { draft: 'neutral', paid: 'success', cancelled: 'neutral' };

export function TdsEntryStateChip({ state }: { state: TdsEntryState }) {
  const { t } = useTdsTranslation();
  return <StatusChip tone={ENTRY_TONE[state]}>{t(`tds:entryState.${state}`)}</StatusChip>;
}

export function TdsDepositStateChip({ state }: { state: TdsDepositState }) {
  const { t } = useTdsTranslation();
  return <StatusChip tone={DEPOSIT_TONE[state]}>{t(`tds:depositState.${state}`)}</StatusChip>;
}
