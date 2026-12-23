import type { FinancialYearView } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { CalendarCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { useFinancialYears } from '../../entities/accounting-book/index.js';
import { FinancialYearStatusChip, ResultAmount, financialYearState, useYearEndOverview, yearEndPath } from '../../entities/financial-year/index.js';
import { ReopenYearAction } from '../../features/reopen-financial-year/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useYearEndTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { Alert, ApiErrorState, Button, DataTable, EmptyState, Skeleton } from '../../shared/ui/index.js';

/** Each year runs every module's checks, so at most this many are read at once. */
const YEARS_SHOWN = 5;

function StateCell({ year }: { year: FinancialYearView }) {
  const { t } = useYearEndTranslation();
  const overview = useYearEndOverview(year.id);
  return (
    <div className="flex flex-col items-start gap-0.5">
      <FinancialYearStatusChip state={financialYearState(year, overview.data, todayIso())} />
      {year.closing ? (
        <span className="text-xs text-text-muted">{t('yearEnd:list.closedBy', { date: formatDate(year.closing.closedAt), name: year.closing.closedByName })}</span>
      ) : null}
    </div>
  );
}

function ResultCell({ year }: { year: FinancialYearView }) {
  const overview = useYearEndOverview(year.id);
  if (overview.isPending) return <Skeleton className="h-4 w-28" />;
  return overview.data?.result ? <ResultAmount netProfit={overview.data.result.netProfit} /> : <span className="text-text-subtle">—</span>;
}

function YearActions({ year }: { year: FinancialYearView }) {
  const { t } = useYearEndTranslation();
  const canApprove = usePermission('accounting.approve');
  const { data } = useYearEndOverview(year.id);
  const canAct = canApprove && data !== undefined && !data.practiceControlled;
  const start = canAct && data.status === 'open' && data.today > year.endDate;
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {canAct && data.canReopen ? (
        <ReopenYearAction size="sm" financialYear={year} transferVoucherNumber={year.closing?.transferVoucherNumber ?? null} lockBeforeClose={data.closing?.lockBeforeClose} />
      ) : null}
      <Button asChild size="sm" variant={start ? 'primary' : 'outline'}>
        <Link to={yearEndPath(year.id)}>{t(start ? 'yearEnd:list.start' : 'yearEnd:list.view')}</Link>
      </Button>
    </div>
  );
}

/** `/accounting/year-end` (T-2011 D2): every financial year, where it stands, its result and the one action that fits. */
export function YearEndListPage() {
  const { t } = useYearEndTranslation();
  const canApprove = usePermission('accounting.approve');
  const years = useFinancialYears();
  const [shown, setShown] = useState(YEARS_SHOWN);
  const rows = useMemo(() => (years.data ?? []).slice(0, shown), [years.data, shown]);
  // Whether a firm manages the books is the same for every year.
  const first = useYearEndOverview(rows[0]?.id ?? '');

  const columns = useMemo<ColumnDef<FinancialYearView, unknown>[]>(
    () => [
      {
        id: 'year',
        header: t('yearEnd:col.year'),
        meta: { mobile: 'title' },
        cell: ({ row }) => (
          <div className="flex flex-col">
            <span className="font-medium text-text">{row.original.label}</span>
            <span className="text-xs tabular-nums text-text-muted">
              {formatDate(row.original.startDate)} - {formatDate(row.original.endDate)}
            </span>
          </div>
        ),
      },
      { id: 'status', header: t('yearEnd:col.status'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => <StateCell year={row.original} /> },
      { id: 'result', header: t('yearEnd:col.result'), meta: { mobile: 'detail', align: 'right' }, cell: ({ row }) => <ResultCell year={row.original} /> },
      // A column, not `rowActions`: on a phone those sit in a menu, which would close the reopen dialog with it.
      { id: 'actions', header: t('yearEnd:col.action'), meta: { mobile: 'detail', align: 'right' }, cell: ({ row }) => <YearActions year={row.original} /> },
    ],
    [t],
  );

  if (years.isError) return <ApiErrorState error={years.error} onRetry={() => void years.refetch()} what={t('yearEnd:what')} />;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold text-text">{t('yearEnd:list.title')}</h2>
        <p className="text-sm text-text-muted">{t('yearEnd:list.description')}</p>
      </div>
      {canApprove && first.data?.practiceControlled ? <Alert tone="info" title={t('yearEnd:practiceControlled')} /> : null}
      <DataTable
        tableId="accounting.yearEnd"
        columns={columns}
        data={rows}
        loading={years.isPending}
        sort={null}
        onSortChange={() => undefined}
        getRowId={(row) => row.id}
        emptyState={<EmptyState icon={CalendarCheck} title={t('yearEnd:list.empty')} description={t('yearEnd:list.emptyHint')} />}
      />
      {(years.data?.length ?? 0) > shown ? (
        <Button type="button" variant="secondary" className="self-center" onClick={() => setShown((n) => n + YEARS_SHOWN)}>
          {t('yearEnd:list.older')}
        </Button>
      ) : null}
    </div>
  );
}
