import type { NoticeSummary } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { MailWarning, ReceiptIndianRupee, Store } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

import { listPracticeNotices, getNoticeSummary } from '../../shared/api/notices.js';
import { getSmallSupplierSummary } from '../../shared/api/small-suppliers.js';
import { getTdsDue } from '../../shared/api/tds.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation, useNoticesTranslation, useSmallSuppliersTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, sumMoney } from '../../shared/lib/money.js';
import { Button, Card, CardSkeleton, cn } from '../../shared/ui/index.js';

interface Figure {
  label: string;
  value: string;
  note?: string;
  /** Past its last day: shown in red. */
  late?: boolean;
}

interface WatchCardProps {
  card: 'notices' | 'smallSuppliers' | 'taxDeducted';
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
        <CardSkeleton className="h-24" />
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

/** T-6708: tax held back from suppliers (TDS) and collected from customers (TCS) that has to go to the government. */
export function TaxDeductedCard() {
  const { t } = useAppTranslation('dashboard');
  const canView = usePermission('tds.view');
  const query = useModuleQuery(['tds', 'due'], getTdsDue, canView);
  if (!canView) return null;

  const kinds = query.data?.kinds;
  const total = (pick: 'owed' | 'lateTax' | 'interest') => sumMoney((kinds ?? []).map((k) => k[pick]));
  const isZero = (amount: string) => !/[1-9]/.test(amount);
  const payBy = kinds?.flatMap((k) => (k.payBy ? [k.payBy] : [])).sort()[0];
  const toRecord = (kinds ?? []).reduce((n, k) => n + k.toRecord, 0);
  const statement = kinds?.[0]?.returnDueOn;
  const owedOf = (kind: 'tds' | 'tcs') => formatMoney(kinds?.find((k) => k.kind === kind)?.owed ?? '0');
  const figures: Figure[] | undefined = kinds && [
    { label: t('watch.taxDeducted.toPay'), value: formatMoney(total('owed')), note: t('watch.taxDeducted.split', { tds: owedOf('tds'), tcs: owedOf('tcs') }) },
    { label: t('watch.taxDeducted.payBy'), value: payBy ? formatDate(payBy) : t('watch.taxDeducted.none'), late: !isZero(total('lateTax')) },
    {
      label: t('watch.taxDeducted.late'),
      value: formatMoney(total('lateTax')),
      late: !isZero(total('lateTax')),
      ...(isZero(total('interest')) ? {} : { note: t('watch.taxDeducted.interest', { amount: formatMoney(total('interest')) }) }),
    },
    { label: t('watch.taxDeducted.toRecord'), value: String(toRecord), ...(statement ? { note: t('watch.taxDeducted.statement', { date: formatDate(statement) }) } : {}) },
  ];
  const nothing = kinds && isZero(total('owed')) && toRecord === 0;
  return <WatchCard card="taxDeducted" icon={ReceiptIndianRupee} to="/tds" figures={nothing ? [] : figures} query={query} />;
}
