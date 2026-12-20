import { useId } from 'react';

import { OpenItemsBlock, PartyBlock, StatementEntries } from './partyStatementParts.js';
import { ReportGate } from './ReportGate.js';
import { useRegisterRange } from './useRegisterRange.js';
import { useReportUrl } from './useReportUrl.js';
import { useMasterDetail } from '../../entities/master/index.js';
import { ReportPartyCombobox, usePartyStatement } from '../../entities/report/index.js';
import { ExportReportButton } from '../../features/export-report/index.js';
import { ReportFilterBar, ReportPeriodMeta, ReportRangePicker } from '../../features/pick-report-range/index.js';
import { PrintReportButton } from '../../features/print-report/index.js';
import { useAccountingTranslation, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Alert, Checkbox, EmptyState, FadeIn, Label, Pagination, Skeleton } from '../../shared/ui/index.js';
import { ReportViewer } from '../../widgets/report-viewer/index.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `/reports/party-statement?partyId&dateFrom&dateTo` (T-1726 D1/D2): the control-ledger statement of one customer or
 * supplier with the documents still open at the end date. Without `partyId` only the party picker shows. The statement carries no
 * confirmation wording; the separate "Balance confirmation" Export/Print pair (Q-RPT-04 option A, big decision 49) sits
 * above it and uses report key `balance_confirmation`, shown per the catalogue.
 */
export function PartyStatementPage() {
  return (
    <ReportGate reportKey="party_statement">
      <PartyStatementBody />
    </ReportGate>
  );
}

function PartyStatementBody() {
  const { t } = useAppTranslation('reports');
  const { t: ta } = useAccountingTranslation();
  const reg = useRegisterRange();
  const url = useReportUrl();
  const pickerId = useId();
  const rawParty = url.params.get('partyId');
  const partyId = rawParty && UUID.test(rawParty) ? rawParty : null;
  const includeOpenItems = url.params.get('openItems') !== 'false';
  const detail = useMasterDetail('parties', partyId);
  const { range } = reg;

  const query = usePartyStatement(
    { partyId: partyId ?? '', ...range, includeOpenItems, page: url.page, pageSize: url.pageSize },
    Boolean(partyId) && reg.enabled,
  );
  const rangeProblem = reg.tooLong ? t('registers.rangeTooLong', { days: reg.maxDays }) : reg.reversed ? t('registers.rangeReversed') : null;
  const partyName = query.data?.party.name ?? detail.data?.name;

  const picker = (
    <div className="flex min-w-0 flex-col gap-1">
      <Label htmlFor={pickerId}>{t('partyStatement.picker.label')}</Label>
      <ReportPartyCombobox
        id={pickerId}
        value={partyId}
        valueName={partyName}
        aria-label={t('partyStatement.picker.label')}
        className="w-full min-w-[14rem] sm:w-80"
        onChange={(id) =>
          url.update((next) => {
            if (id) next.set('partyId', id);
            else next.delete('partyId');
          })
        }
      />
    </div>
  );

  if (!partyId) {
    return (
      <div className="flex flex-col gap-4">
        <header className="flex flex-col gap-1">
          <h2 className="text-xl font-semibold tracking-tight text-text">{t('items.party_statement.title')}</h2>
          <p className="text-sm text-text-muted">{t('items.party_statement.description')}</p>
        </header>
        <ReportFilterBar summary={t('partyStatement.picker.label')}>{picker}</ReportFilterBar>
        <EmptyState title={t('partyStatement.pick.title')} description={t('partyStatement.pick.body')} />
      </div>
    );
  }

  const data = query.data;
  const summary = [
    { label: t('export.summary.period'), value: `${formatDate(range.dateFrom)} - ${formatDate(range.dateTo)}` },
    ...(partyName ? [{ label: t('partyStatement.summary.party'), value: partyName }] : []),
    { label: t('partyStatement.summary.openItems'), value: includeOpenItems ? t('export.summary.yes') : t('export.summary.no') },
  ];

  const confirmationParams = { partyId, ...range };

  return (
    <ReportViewer
      reportKey="party_statement"
      subtitle={<ReportPeriodMeta from={range.dateFrom} to={range.dateTo} />}
      params={{ partyId, ...range, includeOpenItems }}
      summary={summary}
      warnings={data?.meta.warnings}
      isLoading={reg.settings.isLoading || (reg.enabled && query.isLoading)}
      error={rangeProblem ? undefined : (query.error ?? reg.settings.error)}
      onRetry={() => void query.refetch()}
      filters={
        reg.settings.isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <ReportFilterBar summary={ta('accounting:range.summary', { from: formatDate(range.dateFrom), to: formatDate(range.dateTo) })}>
            {picker}
            <ReportRangePicker
              range={range}
              onChange={reg.setRange}
              today={reg.today}
              startMonth={reg.startMonth}
              maxDays={reg.maxDays}
              tooLongMessage={t('registers.rangeTooLong', { days: reg.maxDays })}
            />
            <label className="flex h-9 items-center gap-2 text-sm">
              <Checkbox
                checked={includeOpenItems}
                onChange={(e) =>
                  url.update((next) => {
                    if (e.target.checked) next.delete('openItems');
                    else next.set('openItems', 'false');
                  })
                }
              />
              {t('partyStatement.filter.openItems', { date: formatDate(range.dateTo) })}
            </label>
          </ReportFilterBar>
        )
      }
    >
      {rangeProblem ? (
        <Alert tone="warning" title={rangeProblem} />
      ) : data ? (
        <FadeIn className="flex flex-col gap-5" data-testid="party-statement">
          <section
            aria-label={t('partyStatement.confirmation.label')}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3"
          >
            <p className="min-w-0 text-sm text-text-muted">{t('partyStatement.confirmation.hint')}</p>
            <div className="flex flex-wrap items-center gap-2">
              <ExportReportButton
                reportKey="balance_confirmation"
                title={t('partyStatement.confirmation.label')}
                params={confirmationParams}
                summary={summary.slice(0, 2)}
              />
              <PrintReportButton reportKey="balance_confirmation" params={confirmationParams} />
            </div>
          </section>
          <PartyBlock party={data.party} />
          <div className="flex flex-col gap-3">
            <StatementEntries data={data} />
            {data.data.length === 0 && data.total === 0 ? (
              <EmptyState title={t('partyStatement.empty.title')} description={t('partyStatement.empty.body')} />
            ) : (
              <Pagination
                page={data.page}
                pageSize={data.pageSize}
                total={data.total}
                totalPages={data.totalPages}
                onPageChange={(p) => url.update((next) => (p <= 1 ? next.delete('page') : next.set('page', String(p))), false)}
                onPageSizeChange={(size) => url.update((next) => next.set('pageSize', String(size)))}
              />
            )}
          </div>
          {data.openItems?.map((block) => <OpenItemsBlock key={block.side} block={block} asOf={range.dateTo} />)}
        </FadeIn>
      ) : null}
    </ReportViewer>
  );
}
