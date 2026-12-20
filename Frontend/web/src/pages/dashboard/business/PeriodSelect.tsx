import { DASHBOARD_PERIOD_KEYS } from '@books/shared';
import type { DashboardPeriodKey } from '@books/shared';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { SegmentedControl, Select, useMediaQuery } from '../../../shared/ui/index.js';

interface PeriodSelectProps {
  value: DashboardPeriodKey;
  onChange: (next: DashboardPeriodKey) => void;
}

/** The dashboard period (T-2711 D2): segmented control from `md` up, a select below. The caller keeps it in the URL. */
export function PeriodSelect({ value, onChange }: PeriodSelectProps) {
  const { t } = useAppTranslation('dashboard');
  const wide = useMediaQuery('(min-width: 768px)');
  const options = DASHBOARD_PERIOD_KEYS.map((key) => ({
    value: key,
    label: t(`business.period.options.${key}`),
  }));
  const handle = (next: string) => {
    const match = DASHBOARD_PERIOD_KEYS.find((key) => key === next);
    if (match) onChange(match);
  };
  return wide ? (
    <SegmentedControl options={options} value={value} onValueChange={handle} aria-label={t('business.period.label')} />
  ) : (
    <Select options={options} value={value} onValueChange={handle} aria-label={t('business.period.label')} className="w-44" />
  );
}
