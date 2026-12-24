import { platformAnalyticsWindow } from '@books/shared';
import type { PlatformAnalyticsWindow } from '@books/shared';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { SegmentedControl, Select, useMediaQuery } from '../../../shared/ui/index.js';

/** Window selector (T-2721 D3): segmented control from `md` up, a select below. The page keeps the value in `?window=`. */
export function WindowSelect({ value, onChange }: { value: PlatformAnalyticsWindow; onChange: (next: PlatformAnalyticsWindow) => void }) {
  const { t } = useAppTranslation('dashboard');
  const wide = useMediaQuery('(min-width: 768px)');
  const options = platformAnalyticsWindow.options.map((key) => ({ value: key, label: t(`overview.window.options.${key}`) }));
  const handle = (next: string) => {
    const match = platformAnalyticsWindow.options.find((key) => key === next);
    if (match) onChange(match);
  };
  return wide ? (
    <SegmentedControl options={options} value={value} onValueChange={handle} aria-label={t('overview.window.label')} />
  ) : (
    <Select options={options} value={value} onValueChange={handle} aria-label={t('overview.window.label')} className="w-44" />
  );
}
