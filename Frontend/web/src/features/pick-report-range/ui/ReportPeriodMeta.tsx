import { CalendarRange } from 'lucide-react';

import { useAccountingTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { StatusChip } from '../../../shared/ui/index.js';

export interface ReportPeriodMetaProps {
  /** A range (From, To) or one as-of date. */
  from?: string | undefined;
  to: string;
}

/** The period (or as-of date) of a report as a chip, for the `meta` slot of the page header. */
export function ReportPeriodMeta({ from, to }: ReportPeriodMetaProps) {
  const { t } = useAccountingTranslation();
  return (
    <StatusChip tone="primary" size="md" dot={false} className="tabular-nums">
      <CalendarRange aria-hidden="true" className="h-4 w-4" />
      {from ? t('accounting:range.summary', { from: formatDate(from), to: formatDate(to) }) : t('accounting:range.summaryAsOf', { date: formatDate(to) })}
    </StatusChip>
  );
}
