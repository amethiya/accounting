import type { MonthItemView, PracticeMonthView } from '@books/shared';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipTone } from '../../../shared/ui/index.js';

const ITEM_TONE: Record<MonthItemView['state'], StatusChipTone> = { missing: 'neutral', sent: 'info', all: 'success', none: 'success', again: 'warning' };
const MONTH_TONE: Record<PracticeMonthView['state'], StatusChipTone> = { open: 'info', late: 'danger', complete: 'success', off: 'neutral' };

/** How far one kind of paper is, such as "3 sent" or "All sent". */
export function MonthItemChip({ item }: { item: Pick<MonthItemView, 'state' | 'papers'> }) {
  const { t } = useAppTranslation('portal');
  return <StatusChip tone={ITEM_TONE[item.state]}>{item.state === 'sent' ? t('months.itemSent', { count: item.papers }) : t(`months.item.${item.state}`)}</StatusChip>;
}

export function MonthStateChip({ state }: { state: PracticeMonthView['state'] }) {
  const { t } = useAppTranslation('portal');
  return <StatusChip tone={MONTH_TONE[state]}>{t(`months.state.${state}`)}</StatusChip>;
}
