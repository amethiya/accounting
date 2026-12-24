import { Clock } from 'lucide-react';

import { useReviewTranslation } from '../../../shared/i18n/index.js';
import { StatusChip, cn } from '../../../shared/ui/index.js';

/** A document counts as "near" the SLA once it has waited this share of it. */
const NEAR_SLA_SHARE = 0.75;

export interface AgeChipProps {
  /** Whole hours the document has waited (the server's `ageHours`). */
  ageHours: number;
  /** Waiting longer than the firm's SLA (Q-REV-12 A). */
  overSla: boolean;
  /** The firm's SLA in hours, when known: enables the "near" (warning) tone. */
  slaHours?: number | undefined;
  className?: string | undefined;
}

/**
 * How long a document has waited, as a short relative phrase. Near the firm's SLA it becomes a
 * `warning` chip, over it a `danger` chip that also says "Overdue", so colour is never the only cue.
 */
export function AgeChip({ ageHours, overSla, slaHours, className }: AgeChipProps) {
  const { t } = useReviewTranslation();
  const hours = Math.max(0, ageHours);
  const text =
    hours < 1
      ? t('review:inbox.age.underHour')
      : hours < 24
        ? t('review:inbox.age.hours', { count: hours })
        : t('review:inbox.age.days', { count: Math.floor(hours / 24) });
  if (overSla) {
    return (
      <StatusChip tone="danger" dot={false} className={className} data-testid="age-chip-overdue">
        <Clock aria-hidden="true" className="mr-1 h-3 w-3" />
        {text}
        <span className="sr-only">{`. ${t('review:inbox.age.overdue')}`}</span>
        <span aria-hidden="true" className="ml-1 font-semibold">
          {t('review:inbox.age.overdue')}
        </span>
      </StatusChip>
    );
  }
  if (slaHours && slaHours > 0 && hours >= slaHours * NEAR_SLA_SHARE) {
    return (
      <StatusChip tone="warning" dot={false} className={className} data-testid="age-chip-near">
        <Clock aria-hidden="true" className="mr-1 h-3 w-3" />
        {text}
        <span className="ml-1 font-semibold">{t('review:inbox.age.near')}</span>
      </StatusChip>
    );
  }
  return <span className={cn('whitespace-nowrap tabular-nums text-text-muted', className)}>{text}</span>;
}
