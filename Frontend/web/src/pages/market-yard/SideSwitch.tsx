import { YARD_SIDES } from '@books/shared';
import type { YardSide } from '@books/shared';

import { useMarketYardTranslation } from '../../shared/i18n/index.js';
import { SegmentedControl } from '../../shared/ui/index.js';

/** Buyers or sellers: the two halves of every market yard deal. */
export function SideSwitch({ value, onChange }: { value: YardSide; onChange: (side: YardSide) => void }) {
  const { t } = useMarketYardTranslation();
  return <SegmentedControl aria-label={t('marketYard:bills.side')} options={YARD_SIDES.map((s) => ({ value: s, label: t(`marketYard:side.${s}`) }))} value={value} onValueChange={(v) => onChange(YARD_SIDES.find((s) => s === v) ?? 'buyer')} />;
}
