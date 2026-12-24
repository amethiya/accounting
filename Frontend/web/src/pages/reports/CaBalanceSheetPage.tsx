import { useQuery } from '@tanstack/react-query';
import { ArrowRightLeft, PencilLine } from 'lucide-react';
import { useState } from 'react';

import { ReportGate } from './ReportGate.js';
import { useReportUrl } from './useReportUrl.js';
import { useFinancialYears } from '../../entities/accounting-book/index.js';
import { MoveLedgerDrawer, WrittenNotesDrawer } from '../../features/edit-ca-format/index.js';
import { ReportPeriodMeta } from '../../features/pick-report-range/index.js';
import { caBalanceSheetKeys, getCaBalanceSheet } from '../../shared/api/caBalanceSheet.js';
import { useCompanyKey } from '../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { Alert, Button, EmptyState, FormField, Select } from '../../shared/ui/index.js';
import { CaChecks, CaNotes, CaStatement } from '../../widgets/ca-balance-sheet/index.js';
import { ReportViewer } from '../../widgets/report-viewer/index.js';

const YEAR_PARAM = 'year';

/** `/reports/balance-sheet-ca` (T-5801): the balance sheet the way ICAI lays it out for shops and partnerships. */
export function CaBalanceSheetPage() {
  return (
    <ReportGate reportKey="balance_sheet_ca">
      <CaBalanceSheetBody />
    </ReportGate>
  );
}

function CaBalanceSheetBody() {
  const { t } = useAppTranslation('reports');
  const { params, update } = useReportUrl();
  const companyKey = useCompanyKey();
  const canEdit = usePermission('accounting.edit');
  const [open, setOpen] = useState<'move' | 'write' | null>(null);
  const today = todayIso();
  const years = useFinancialYears();
  const list = (years.data ?? []).filter((y) => y.startDate <= today);
  // The year that ended last is the one accounts are being made for; else the running one.
  const year = list.find((y) => y.label === params.get(YEAR_PARAM)) ?? list.find((y) => y.endDate < today) ?? list[0];
  const asOf = year ? (year.endDate < today ? year.endDate : today) : '';
  const query = useQuery({
    queryKey: caBalanceSheetKeys.asOf(companyKey, asOf),
    queryFn: () => getCaBalanceSheet(asOf),
    enabled: asOf !== '',
    retry: false,
  });
  const data = query.data;

  return (
    <ReportViewer
      reportKey="balance_sheet_ca"
      subtitle={asOf ? <ReportPeriodMeta to={asOf} /> : null}
      params={{ asOf }}
      summary={[{ label: t('export.summary.asOf'), value: asOf ? formatDate(asOf) : '' }]}
      warnings={data?.meta.warnings}
      isLoading={years.isLoading || (asOf !== '' && query.isLoading)}
      error={years.error ?? query.error}
      onRetry={() => void (years.error ? years.refetch() : query.refetch())}
      filters={
        <div className="flex flex-wrap items-end justify-between gap-3">
          <FormField label={t('caFormat.year')} className="w-48">
            <Select options={list.map((y) => ({ value: y.label, label: y.label }))} value={year?.label ?? ''} onValueChange={(label) => update((next) => next.set(YEAR_PARAM, label), false)} />
          </FormField>
          {canEdit && data ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen('move')}>
                <ArrowRightLeft aria-hidden="true" className="h-4 w-4" />
                {t('caFormat.move.title')}
              </Button>
              <Button type="button" variant="outline" onClick={() => setOpen('write')}>
                <PencilLine aria-hidden="true" className="h-4 w-4" />
                {t('caFormat.write.title')}
              </Button>
            </div>
          ) : null}
        </div>
      }
    >
      {!year ? <EmptyState title={t('caFormat.noYear')} /> : null}
      {data ? (
        <div className="flex flex-col gap-5">
          {data.balanced ? null : <Alert tone="danger" title={t('balanceSheet.unbalanced')} />}
          <CaChecks checks={data.checks} />
          {data.lines.length === 0 ? (
            <EmptyState title={t('caFormat.empty')} />
          ) : (
            <>
              <CaStatement data={data} />
              <section aria-labelledby="ca-notes" className="flex flex-col gap-3">
                <h2 id="ca-notes" className="text-lg font-semibold text-text">{t('caFormat.row.notes')}</h2>
                <CaNotes data={data} />
              </section>
              <p className="text-sm text-text-muted">{t('caFormat.footnote')}</p>
            </>
          )}
          {open === 'move' ? <MoveLedgerDrawer data={data} onClose={() => setOpen(null)} /> : null}
          {open === 'write' ? <WrittenNotesDrawer data={data} onClose={() => setOpen(null)} /> : null}
        </div>
      ) : null}
    </ReportViewer>
  );
}
