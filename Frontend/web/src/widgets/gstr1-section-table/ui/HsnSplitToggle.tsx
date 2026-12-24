import type { HsnSplitFilter } from './filterHsnRows.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { SegmentedControl } from '../../../shared/ui/index.js';

/** All / B2B / B2C for HSN rows, shown when the period reports the split (rules `hsnSplit`). */
export function HsnSplitToggle({ value, onChange }: { value: HsnSplitFilter; onChange: (next: HsnSplitFilter) => void }) {
  const { t } = useGstTranslation();
  return (
    <SegmentedControl
      aria-label={t('gst:gstr1.splitLabel')}
      options={[
        { value: 'all', label: t('gst:gstr1.split.all') },
        { value: 'b2b', label: t('gst:gstr1.split.b2b') },
        { value: 'b2c', label: t('gst:gstr1.split.b2c') },
      ]}
      value={value}
      onValueChange={(next) => onChange(next as HsnSplitFilter)}
    />
  );
}
