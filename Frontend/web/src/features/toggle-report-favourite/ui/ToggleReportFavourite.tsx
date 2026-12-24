import type { ReportKey } from '@books/shared';
import { Star } from 'lucide-react';

import { useReportCatalogItem, useToggleFavourite } from '../../../entities/report/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { AutoTooltip, cn } from '../../../shared/ui/index.js';

export interface ToggleReportFavouriteProps {
  reportKey: ReportKey;
  /** `icon` is the bare star (cards); `button` adds the label (viewer header). */
  variant?: 'icon' | 'button';
  className?: string;
}

/**
 * The favourite star (T-1721 D7). Renders nothing until the catalogue lists the report for this user, so
 * an unknown report is never offered (fail closed). `aria-pressed` carries the state.
 */
export function ToggleReportFavourite({ reportKey, variant = 'icon', className }: ToggleReportFavouriteProps) {
  const { t } = useAppTranslation('reports');
  const item = useReportCatalogItem(reportKey);
  const toggle = useToggleFavourite(t('favourite.error'));
  if (!item) return null;
  const pressed = item.favourite;
  const label = pressed ? t('favourite.remove') : t('favourite.add');
  const button = (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={variant === 'icon' ? label : undefined}
      data-variant={variant === 'button' ? variant : undefined}
      data-report-favourite={reportKey}
      onClick={() => toggle.mutate({ key: reportKey, favourite: !pressed })}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        variant === 'icon'
          ? 'h-8 w-8 hover:bg-surface-muted'
          : 'h-9 border border-border-strong bg-surface px-3 text-text hover:bg-surface-muted',
        variant === 'icon' && (pressed ? 'text-warning' : 'text-text-muted hover:text-text'),
        className,
      )}
    >
      <Star aria-hidden="true" className={cn('h-4 w-4', pressed && 'fill-current')} />
      {variant === 'button' ? <span>{label}</span> : null}
    </button>
  );
  return variant === 'icon' ? <AutoTooltip label={label}>{button}</AutoTooltip> : button;
}
