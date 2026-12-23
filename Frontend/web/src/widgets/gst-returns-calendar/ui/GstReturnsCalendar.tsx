import { isPeriodAllowed } from '@books/shared';
import type { GstReturnPeriodView } from '@books/shared';
import { AlertTriangle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { GstReturnStatusChip, availableFinancialYears, fyLabel, fyStartOf, periodRoute, useGstReturns } from '../../../entities/gst/index.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../../shared/lib/dates.js';
import { ApiErrorState, SectionCard, Select, Skeleton, Tooltip, cn } from '../../../shared/ui/index.js';

export interface GstReturnsCalendarProps {
  /** The period the centre is showing; its financial year is the one the calendar opens on. */
  period: string;
}

function Cell({ view, to, enabled }: { view: GstReturnPeriodView; to: string; enabled: boolean }) {
  const { t } = useGstTranslation();
  const overdue = view.due.overdue && view.status !== 'filed';
  const drift = (view.driftCount ?? 0) > 0;
  const body = (
    <span className="flex flex-col items-start gap-1">
      <span className="flex items-center gap-1.5">
        <GstReturnStatusChip status={view.status} />
        {drift ? (
          <Tooltip content={t('gst:calendar.drift', { count: view.driftCount ?? 0 })}>
            <span className="text-warning" role="img" aria-label={t('gst:calendar.drift', { count: view.driftCount ?? 0 })}>
              <AlertTriangle aria-hidden="true" className="size-4" />
            </span>
          </Tooltip>
        ) : null}
      </span>
      <span className={cn('text-xs', overdue ? 'font-medium text-danger' : 'text-text-muted')}>
        {overdue ? t('gst:calendar.overdue', { date: formatDate(view.due.date) }) : t('gst:calendar.due', { date: formatDate(view.due.date) })}
      </span>
    </span>
  );
  if (!enabled) return <span className="opacity-60">{body}</span>;
  return (
    <Link to={to} className="block rounded-md p-1 hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {body}
    </Link>
  );
}

/** The filing calendar of the financial year (T-1914 D7): every period with its GSTR-1 and GSTR-3B status, due date, overdue and drift. A cell opens that working. */
export function GstReturnsCalendar({ period }: GstReturnsCalendarProps) {
  const { t } = useGstTranslation();
  const today = todayIso();
  const [fy, setFy] = useState(fyStartOf(period));
  const periodFy = fyStartOf(period);
  useEffect(() => {
    setFy(periodFy);
  }, [periodFy]);
  const query = useGstReturns(fy);
  const years = availableFinancialYears(today);

  return (
    <SectionCard
      title={t('gst:calendar.title')}
      description={t('gst:calendar.description')}
      actions={
        <Select
          aria-label={t('gst:period.yearLabel')}
          className="w-36"
          value={String(fy)}
          onValueChange={(next) => setFy(Number(next))}
          options={years.map((y) => ({ value: String(y), label: t('gst:period.fy', { year: fyLabel(y) }) }))}
        />
      }
      bodyClassName="p-0"
    >
      {query.isError ? (
        <div className="p-4">
          <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('gst:calendar.what')} />
        </div>
      ) : query.isPending ? (
        <div className="flex flex-col gap-2 p-4" aria-busy="true">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : (
        <table className="w-full table-fixed text-sm">
          <caption className="sr-only">{t('gst:calendar.title')}</caption>
          <thead className="bg-header text-xs font-semibold text-header-foreground">
            <tr>
              <th scope="col" className="w-[28%] px-3 py-2 text-left font-medium">{t('gst:calendar.period')}</th>
              <th scope="col" className="px-2 py-2 text-left font-medium">{t('gst:cards.gstr1.title')}</th>
              <th scope="col" className="px-2 py-2 text-left font-medium">{t('gst:cards.gstr3b.title')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {query.data.periods.map((row) => {
              const allowed = isPeriodAllowed(row.period, today);
              const current = row.period === period;
              return (
                <tr key={row.period} className={cn(current && 'bg-primary-subtle')}>
                  <th scope="row" className="px-3 py-2 text-left align-top font-medium text-text">
                    {row.label}
                  </th>
                  <td className="px-2 py-1.5 align-top">
                    <Cell view={row.gstr1} to={periodRoute('/gst/gstr1', row.period)} enabled={allowed} />
                  </td>
                  <td className="px-2 py-1.5 align-top">
                    <Cell view={row.gstr3b} to={periodRoute('/gst/gstr3b', row.period)} enabled={allowed} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </SectionCard>
  );
}
