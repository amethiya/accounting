import { BadgeIndianRupee } from 'lucide-react';
import { Link } from 'react-router-dom';

import { PracticeCardError } from './PracticeCardError.js';
import { defaultPeriod, formatGstPeriod, usePracticeGstStatus } from '../../../entities/gst/index.js';
import { htmlLang, useAppTranslation } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';
import { StatCard } from '../../../shared/ui/index.js';

/** Clients late with GST for the month now being filed (T-1915 D4), with how many still have a return to file. Opens the board. */
export function GstStatusCard({ firmId }: { firmId: string }) {
  const { t, i18n } = useAppTranslation('dashboard');
  const period = defaultPeriod('monthly', todayIso());
  const query = usePracticeGstStatus(firmId, { period, page: 1, pageSize: 1 });
  const label = t('practice.gst.label');
  if (query.isError) return <PracticeCardError label={label} onRetry={() => void query.refetch()} />;
  const summary = query.data?.summary;
  return (
    <StatCard
      label={label}
      icon={BadgeIndianRupee}
      {...(summary ? { description: t('practice.gst.hint', { count: summary.pending, period: formatGstPeriod(period, htmlLang(i18n.language)) }) } : {})}
      value={summary ? <span className={summary.overdue > 0 ? 'text-danger' : undefined}>{summary.overdue}</span> : '—'}
      loading={!summary}
      href={summary && summary.overdue > 0 ? `/practice/gst?period=${period}&status=overdue` : `/practice/gst?period=${period}`}
      linkComponent={Link}
    />
  );
}
