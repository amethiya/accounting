import { useYearEndTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipTone } from '../../../shared/ui/index.js';
import type { FinancialYearState } from '../model/state.js';

const TONE: Record<FinancialYearState, StatusChipTone> = {
  open: 'neutral',
  inProgress: 'info',
  ready: 'success',
  attention: 'warning',
  closed: 'success',
};

export function FinancialYearStatusChip({ state }: { state: FinancialYearState }) {
  const { t } = useYearEndTranslation();
  return <StatusChip tone={TONE[state]}>{t(`yearEnd:state.${state}`)}</StatusChip>;
}
