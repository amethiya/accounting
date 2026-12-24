import type { SmallBalanceWriteOff } from '@books/shared';

import { useBankingTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipTone } from '../../../shared/ui/index.js';

const TONE: Record<SmallBalanceWriteOff['state'], StatusChipTone> = { draft: 'neutral', waiting: 'warning', done: 'success', cancelled: 'neutral' };

export function SmallBalanceStateChip({ state }: { state: SmallBalanceWriteOff['state'] }) {
  const { t } = useBankingTranslation();
  return <StatusChip tone={TONE[state]}>{t(`banking:smallBalances.state.${state}`)}</StatusChip>;
}
