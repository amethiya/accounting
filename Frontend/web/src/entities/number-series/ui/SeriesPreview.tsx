import { useSettingsTranslation } from '../../../shared/i18n/index.js';
import { cn } from '../../../shared/ui/index.js';

export interface SeriesPreviewProps {
  /** The number as it would print, or null while the inputs are not valid yet. */
  value: string | null;
  className?: string;
}

/** The live preview of the next number: monospace, announced politely as the user types. */
export function SeriesPreview({ value, className }: SeriesPreviewProps) {
  const { t } = useSettingsTranslation();
  return (
    <span className={cn('inline-flex flex-col gap-0.5', className)}>
      <span className="text-xs text-text-subtle">{t('settings:numberSeries.preview')}</span>
      <output aria-live="polite" className="font-mono text-sm text-text">
        {value ?? t('settings:numberSeries.previewUnavailable')}
      </output>
    </span>
  );
}
