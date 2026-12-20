import { useMemo } from 'react';

import { ReportGate } from './ReportGate.js';
import { useReportUrl } from './useReportUrl.js';
import { useAccountingSettings } from '../../entities/accounting-book/index.js';
import { useBankBook, useBankLedgerOptions, useCashBook, useCashLedgerOptions } from '../../entities/report/index.js';
import { ReportFilterBar, ReportPeriodMeta, ReportRangePicker, useReportRange } from '../../features/pick-report-range/index.js';
import { useAccountingTranslation, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { EmptyState, Label, Select, Skeleton } from '../../shared/ui/index.js';
import { CashBankBook } from '../../widgets/cash-bank-book/index.js';
import { ReportViewer } from '../../widgets/report-viewer/index.js';

const ALL = 'all';

/** `/reports/cash-book` (T-1722 D2): every cash ledger together, or one of them. */
export function CashBookPage() {
  return (
    <ReportGate reportKey="cash_book">
      <CashBookBody />
    </ReportGate>
  );
}

function CashBookBody() {
  const { t } = useAppTranslation('reports');
  const { t: ta } = useAccountingTranslation();
  const settings = useAccountingSettings();
  const startMonth = settings.data?.financialYearStartMonth ?? 4;
  const { range, setRange, today } = useReportRange('thisMonth', startMonth);
  const { params, update, page, pageSize } = useReportUrl();
  const ledgerId = params.get('ledgerId') ?? undefined;
  const ledgers = useCashLedgerOptions(range);
  const query = useCashBook({ ...range, ...(ledgerId ? { ledgerId } : {}), page, pageSize });
  const ledgerName = ledgers.data?.find((l) => l.id === ledgerId)?.name;

  const options = useMemo(
    () => [{ value: ALL, label: t('cashBook.allLedgers') }, ...(ledgers.data ?? []).map((l) => ({ value: l.id, label: l.name }))],
    [ledgers.data, t],
  );

  return (
    <ReportViewer
      reportKey="cash_book"
      subtitle={<ReportPeriodMeta from={range.dateFrom} to={range.dateTo} />}
      params={{ ...range, ...(ledgerId ? { ledgerId } : {}) }}
      summary={[
        { label: t('export.summary.period'), value: `${formatDate(range.dateFrom)} - ${formatDate(range.dateTo)}` },
        { label: t('export.summary.cashLedger'), value: ledgerName ?? t('cashBook.allLedgers') },
      ]}
      warnings={query.data?.meta.warnings}
      isLoading={query.isLoading || settings.isLoading}
      error={query.error ?? settings.error}
      onRetry={() => void query.refetch()}
      filters={
        settings.isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <ReportFilterBar summary={ta('accounting:range.summary', { from: formatDate(range.dateFrom), to: formatDate(range.dateTo) })}>
            <ReportRangePicker range={range} onChange={setRange} today={today} startMonth={startMonth} />
            <div className="flex flex-col gap-1">
              <Label>{t('cashBook.filter.ledger')}</Label>
              <Select
                aria-label={t('cashBook.filter.ledger')}
                options={options}
                value={ledgerId ?? ALL}
                onValueChange={(v) => update((next) => (v === ALL ? next.delete('ledgerId') : next.set('ledgerId', v)))}
                className="h-9 w-56 text-sm"
              />
            </div>
          </ReportFilterBar>
        )
      }
    >
      {query.data ? (
        <CashBankBook
          kind="cash"
          data={query.data}
          dateFrom={range.dateFrom}
          dateTo={range.dateTo}
          onPageChange={(p) => update((next) => (p <= 1 ? next.delete('page') : next.set('page', String(p))), false)}
          onPageSizeChange={(size) => update((next) => next.set('pageSize', String(size)))}
        />
      ) : null}
    </ReportViewer>
  );
}

/** `/reports/bank-book` (T-1722 D2): one bank ledger, chosen from the company's bank accounts. */
export function BankBookPage() {
  return (
    <ReportGate reportKey="bank_book">
      <BankBookBody />
    </ReportGate>
  );
}

function BankBookBody() {
  const { t } = useAppTranslation('reports');
  const { t: ta } = useAccountingTranslation();
  const settings = useAccountingSettings();
  const startMonth = settings.data?.financialYearStartMonth ?? 4;
  const { range, setRange, today } = useReportRange('thisMonth', startMonth);
  const { params, update, page, pageSize } = useReportUrl();
  const banks = useBankLedgerOptions();
  const ledgerId = params.get('ledgerId') ?? undefined;
  const query = useBankBook({ ...range, ...(ledgerId ? { ledgerId } : {}), page, pageSize });
  const ledgerName = query.data?.ledgers[0]?.name ?? banks.data?.find((b) => b.ledgerId === ledgerId)?.name;

  const options = useMemo(() => {
    const list = (banks.data ?? []).map((b) => ({ value: b.ledgerId, label: b.bankName ? `${b.name} (${b.bankName})` : b.name }));
    // A shared link may name a bank ledger that is not a bank account master (an OD or CC ledger): keep it selectable.
    if (ledgerId && !list.some((o) => o.value === ledgerId) && ledgerName) list.push({ value: ledgerId, label: ledgerName });
    return list;
  }, [banks.data, ledgerId, ledgerName]);

  return (
    <ReportViewer
      reportKey="bank_book"
      subtitle={<ReportPeriodMeta from={range.dateFrom} to={range.dateTo} />}
      params={ledgerId ? { ...range, ledgerId } : { ...range }}
      summary={[
        { label: t('export.summary.period'), value: `${formatDate(range.dateFrom)} - ${formatDate(range.dateTo)}` },
        { label: t('export.summary.bankLedger'), value: ledgerName ?? '' },
      ]}
      warnings={query.data?.meta.warnings}
      isLoading={ledgerId ? query.isLoading || settings.isLoading : settings.isLoading}
      error={ledgerId ? (query.error ?? settings.error) : settings.error}
      onRetry={() => void query.refetch()}
      filters={
        settings.isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <ReportFilterBar summary={ta('accounting:range.summary', { from: formatDate(range.dateFrom), to: formatDate(range.dateTo) })}>
            <ReportRangePicker range={range} onChange={setRange} today={today} startMonth={startMonth} />
            <div className="flex flex-col gap-1">
              <Label>{t('bankBook.filter.ledger')}</Label>
              <Select
                aria-label={t('bankBook.filter.ledger')}
                options={options}
                value={ledgerId ?? ''}
                placeholder={t('bankBook.filter.placeholder')}
                onValueChange={(v) => update((next) => next.set('ledgerId', v))}
                className="h-9 w-64 text-sm"
              />
            </div>
          </ReportFilterBar>
        )
      }
    >
      {!ledgerId ? (
        <EmptyState
          title={banks.isSuccess && options.length === 0 ? t('bankBook.noBank.title') : t('bankBook.pick.title')}
          description={banks.isSuccess && options.length === 0 ? t('bankBook.noBank.body') : t('bankBook.pick.body')}
        />
      ) : query.data ? (
        <CashBankBook
          kind="bank"
          data={query.data}
          dateFrom={range.dateFrom}
          dateTo={range.dateTo}
          onPageChange={(p) => update((next) => (p <= 1 ? next.delete('page') : next.set('page', String(p))), false)}
          onPageSizeChange={(size) => update((next) => next.set('pageSize', String(size)))}
        />
      ) : null}
    </ReportViewer>
  );
}
