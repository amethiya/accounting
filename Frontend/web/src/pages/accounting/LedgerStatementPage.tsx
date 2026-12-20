import { ArrowLeft } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { useAccountingSettings } from '../../entities/accounting-book/index.js';
import { useLedgerStatement } from '../../entities/voucher/index.js';
import { ReportFilterBar, ReportHeader, ReportPeriodMeta, ReportRangePicker, useReportRange } from '../../features/pick-report-range/index.js';
import { useAccountingTranslation, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { usePageCrumb } from '../../shared/lib/page-crumb.js';
import { ReportErrorState, Skeleton } from '../../shared/ui/index.js';
import { StatementLedgerPicker } from '../../widgets/ledger-balances/index.js';
import { LedgerStatement } from '../../widgets/ledger-statement/index.js';
import { ReportActions } from '../../widgets/report-viewer/index.js';

const BACK_CLASS =
  'inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** `/accounting/ledgers/:ledgerId` (T-0806 D4): one ledger's statement with a running balance; range and page live in the URL. */
export function LedgerStatementPage() {
  const { ledgerId } = useParams();
  const { t } = useAccountingTranslation();
  const { t: tr } = useAppTranslation('reports');
  const navigate = useNavigate();
  const settings = useAccountingSettings();
  const startMonth = settings.data?.financialYearStartMonth ?? 4;
  const { range, setRange, today } = useReportRange('thisFy', startMonth);
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
  const pageSize = Math.max(1, Number.parseInt(params.get('pageSize') ?? '50', 10) || 50);
  const statementParams = { dateFrom: range.dateFrom, dateTo: range.dateTo, page, pageSize };
  // The widget reads the same query; this call only names the ledger in the picker (the cache is shared).
  const statement = useLedgerStatement(ledgerId ?? null, statementParams);
  usePageCrumb(statement.data?.ledger.name);

  function update(mutate: (next: URLSearchParams) => void) {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      mutate(next);
      return next;
    });
  }

  if (settings.error) {
    return <ReportErrorState error={settings.error} onRetry={() => void settings.refetch()} what={t('accounting:ledgerStatement.what')} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <Link to="/accounting/ledgers" className={BACK_CLASS}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('accounting:ledgerStatement.back')}
      </Link>
      <ReportHeader
        title={t('accounting:ledgerStatement.title')}
        description={t('accounting:ledgerStatement.description')}
        meta={<ReportPeriodMeta from={range.dateFrom} to={range.dateTo} />}
        actions={
          ledgerId ? (
            <ReportActions
              reportKey="ledger_statement"
              params={{ ledgerId, dateFrom: range.dateFrom, dateTo: range.dateTo }}
              summary={[
                ...(statement.data ? [{ label: tr('export.summary.ledger'), value: statement.data.ledger.name }] : []),
                { label: tr('export.summary.period'), value: `${formatDate(range.dateFrom)} - ${formatDate(range.dateTo)}` },
              ]}
            />
          ) : null
        }
      />
      {settings.isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <div className="flex flex-col gap-3">
          <StatementLedgerPicker
            selected={statement.data?.ledger ?? null}
            asOf={range.dateTo}
            onSelect={(id) => void navigate(`/accounting/ledgers/${id}?dateFrom=${range.dateFrom}&dateTo=${range.dateTo}`)}
          />
          <ReportFilterBar summary={t('accounting:range.summary', { from: formatDate(range.dateFrom), to: formatDate(range.dateTo) })}>
            <ReportRangePicker range={range} onChange={setRange} today={today} startMonth={startMonth} />
          </ReportFilterBar>
        </div>
      )}
      {settings.isLoading || !ledgerId ? null : (
        <LedgerStatement
          ledgerId={ledgerId}
          params={statementParams}
          onPageChange={(p) => update((next) => (p <= 1 ? next.delete('page') : next.set('page', String(p))))}
          onPageSizeChange={(size) =>
            update((next) => {
              next.set('pageSize', String(size));
              next.delete('page');
            })
          }
        />
      )}
    </div>
  );
}
