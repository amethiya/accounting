import type { NoticeSummary } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { MailWarning, Store } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

import { listPracticeNotices, getNoticeSummary } from '../../shared/api/notices.js';
import { getSmallSupplierSummary } from '../../shared/api/small-suppliers.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation, useNoticesTranslation, useSmallSuppliersTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Button, Card, Skeleton, cn } from '../../shared/ui/index.js';

interface Figure {
  label: string;
  value: string;
  note?: string;
  /** Past its last day: shown in red. */
  late?: boolean;
}

interface WatchCardProps {
  card: 'notices' | 'smallSuppliers';
  icon: LucideIcon;
  to: string;
  /** `undefined` while loading; an empty list means nothing needs a look. */
  figures: Figure[] | undefined;
  query: { isError: boolean; refetch: () => unknown };
}

/** A dashboard card of a few figures to keep an eye on, with a link to their page. */
function WatchCard({ card, icon: Icon, to, figures, query }: WatchCardProps) {
  const { t } = useAppTranslation('dashboard');
  const title = t(`watch.${card}.title`);
  return (
    <Card className="flex flex-col gap-4 p-4">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary-subtle text-primary">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-text">{title}</h3>
          <p className="text-sm text-text-muted">{t(`watch.${card}.hint`)}</p>
        </div>
      </div>
      {query.isError ? (
        <div className="flex flex-col items-start gap-3 text-sm text-text-muted">
          <p>{t('business.loadFailed', { label: title })}</p>
          <Button type="button" size="sm" variant="secondary" onClick={() => void query.refetch()}>
            {t('business.retry')}
          </Button>
        </div>
      ) : !figures ? (
        <Skeleton className="h-24 w-full" />
      ) : figures.length === 0 ? (
        <p className="text-sm text-text">{t(`watch.${card}.empty`)}</p>
      ) : (
        <dl className="grid grid-cols-2 gap-4">
          {figures.map((f) => (
            <div key={f.label} className="flex min-w-0 flex-col gap-1">
              <dt className="text-sm text-text-muted">{f.label}</dt>
              <dd className={cn('break-words text-lg font-semibold tabular-nums', f.late ? 'text-danger' : 'text-text')}>{f.value}</dd>
              {f.note ? <dd className="text-sm text-text-muted">{f.note}</dd> : null}
            </div>
          ))}
        </dl>
      )}
      <Link to={to} className="mt-auto self-start text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {t(`watch.${card}.link`)}
      </Link>
    </Card>
  );
}

function useNoticeFigures(summary: NoticeSummary | undefined): Figure[] | undefined {
  const { t } = useNoticesTranslation();
  if (!summary) return undefined;
  if (summary.open === 0 && Number(summary.demand) === 0) return [];
  return [
    { label: t('notices:summary.open'), value: String(summary.open) },
    { label: t('notices:summary.late'), value: String(summary.late), late: summary.late > 0 },
    { label: t('notices:summary.soon'), value: String(summary.soon) },
    { label: t('notices:summary.demand'), value: formatMoney(summary.demand) },
  ];
}

/** This company's tax notices. */
export function NoticesCard() {
  const canView = usePermission('gst.view');
  const query = useModuleQuery(['notices', 'summary'], getNoticeSummary, canView);
  const figures = useNoticeFigures(query.data);
  return canView ? <WatchCard card="notices" icon={MailWarning} to="/notices" figures={figures} query={query} /> : null;
}

/** The tax notices of every client of an accounting firm. */
export function PracticeNoticesCard({ firmId }: { firmId: string }) {
  const canView = usePermission('gst.view');
  const query = useQuery({
    queryKey: ['practice', firmId, 'notices', 'summary'],
    queryFn: ({ signal }) => listPracticeNotices(firmId, { page: 1, pageSize: 1, show: 'open' }, signal),
    enabled: canView,
  });
  const figures = useNoticeFigures(query.data?.summary);
  return canView ? <WatchCard card="notices" icon={MailWarning} to="/practice/notices" figures={figures} query={query} /> : null;
}

/** Bills of micro and small suppliers, by how close the last day to pay is. */
export function SmallSuppliersCard() {
  const { t } = useSmallSuppliersTranslation();
  const canView = usePermission('purchase.view');
  const query = useModuleQuery(['small-suppliers', 'summary'], getSmallSupplierSummary, canView);
  if (!canView) return null;

  const s = query.data;
  const money = (label: string, part: { count: number; amount: string }) => ({ label, value: formatMoney(part.amount), note: t('smallSuppliers:summary.bills', { count: part.count }) });
  const figures = s && [
    { ...money(t('smallSuppliers:summary.late'), s.late), late: s.late.count > 0 },
    money(t('smallSuppliers:summary.soon'), s.soon),
    money(t('smallSuppliers:summary.yearEnd', { date: formatDate(s.yearEnd) }), s.byYearEnd),
    { label: t('smallSuppliers:summary.notAsked'), value: String(s.notAsked), note: t('smallSuppliers:summary.notAskedHint') },
  ];
  const nothing = s && s.late.count + s.soon.count + s.byYearEnd.count + s.notAsked === 0;
  return <WatchCard card="smallSuppliers" icon={Store} to="/purchase/small-suppliers" figures={nothing ? [] : figures} query={query} />;
}
