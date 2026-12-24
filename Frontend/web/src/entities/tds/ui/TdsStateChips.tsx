import type { TdsDepositState, TdsEntryState, TdsHeldEntry, TdsHeldProof } from '@books/shared';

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

const PROOF_TONE: Record<TdsHeldProof, StatusChipTone> = { waiting: 'warning', certificate: 'info', confirmed: 'success' };

/** Tax a customer held back: a draft or cancelled entry says so; one in the books says how far its proof has come. */
export function TdsHeldChip({ entry }: { entry: Pick<TdsHeldEntry, 'state' | 'proof'> }) {
  const { t } = useTdsTranslation();
  if (entry.state !== 'recorded') return <StatusChip tone="neutral">{t(`tds:entryState.${entry.state}`)}</StatusChip>;
  return <StatusChip tone={PROOF_TONE[entry.proof]}>{t(`tds:held.proof.${entry.proof}`)}</StatusChip>;
}
