import { ArrowLeft } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';

import { GodownSelect } from '../../entities/godown/index.js';
import { useFinancialYearStartMonth, useInventorySummary, useItemLedger } from '../../entities/stock/index.js';
import { EditItemValuationMethod } from '../../features/edit-item-valuation-method/index.js';
import { ReportFilterBar, ReportRangePicker, spansFinancialYears, useReportRange } from '../../features/pick-report-range/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation, useInventoryTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Alert, Label, PageHeader, Skeleton } from '../../shared/ui/index.js';
import { ItemStockLedger } from '../../widgets/item-stock-ledger/index.js';
import { ReportActions } from '../../widgets/report-viewer/index.js';

const BACK_CLASS =
  'inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * `/inventory/stock/:itemId` (T-1207 D4): one item's movement ledger. Range, godown and page live
 * in the URL. The range is held to one financial year: a hand-edited range across two years shows
 * an inline hint and is not requested; the server's `DATE_RANGE_INVALID` is mapped by the widget.
 */
export function ItemLedgerPage() {
  const { itemId = '' } = useParams();
  const { t } = useInventoryTranslation();
  const { t: tr } = useAppTranslation('reports');
  const summary = useInventorySummary();
  const canSeeValues = usePermission('accounting.view');
  const startMonthKnown = useFinancialYearStartMonth();
  const startMonth = startMonthKnown ?? 4;
  const { range, setRange, today } = useReportRange('thisFy', startMonth);
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
  const pageSize = Math.max(1, Number.parseInt(params.get('pageSize') ?? '100', 10) || 100);
  const multiGodown = summary.data?.multiGodown === true;
  const godownParam = params.get('godownId');
  const godownId = multiGodown && godownParam ? godownParam : undefined;
  const spans = startMonthKnown !== null && spansFinancialYears(range, startMonth);

  // Same query as the ledger below (one request, shared cache): the item's name for the export dialog.
  const itemName = useItemLedger(itemId, { from: range.dateFrom, to: range.dateTo, godownId, page, pageSize }, !spans && startMonthKnown !== null).data?.item.name;
  const exportParams = { itemId, from: range.dateFrom, to: range.dateTo, ...(godownId ? { godownId } : {}) };
  const exportSummary = [
    ...(itemName ? [{ label: t('inventory:reports.item'), value: itemName }] : []),
    { label: tr('export.summary.period'), value: `${formatDate(range.dateFrom)} - ${formatDate(range.dateTo)}` },
  ];

  function update(mutate: (next: URLSearchParams) => void) {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      mutate(next);
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Link to="/inventory/stock" className={`${BACK_CLASS} max-md:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('inventory:ledger.back')}
      </Link>
      <PageHeader
        title={t('inventory:ledger.title')}
        description={t('inventory:ledger.description')}
        {...(startMonthKnown === null || spans ? {} : { primaryAction: <ReportActions reportKey="stock_movement" params={exportParams} summary={exportSummary} /> })}
      />
      {startMonthKnown === null ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <ReportFilterBar summary={t('inventory:ledger.rangeSummary', { from: formatDate(range.dateFrom), to: formatDate(range.dateTo) })}>
          <ReportRangePicker range={range} onChange={setRange} today={today} startMonth={startMonth} />
          {multiGodown ? (
            <div className="flex flex-col gap-1 md:w-48">
              <Label>{t('inventory:godown.select')}</Label>
              <GodownSelect
                value={godownId}
                onChange={(id) =>
                  update((next) => {
                    if (id) next.set('godownId', id);
                    else next.delete('godownId');
                    next.delete('page');
                  })
                }
              />
            </div>
          ) : null}
        </ReportFilterBar>
      )}
      {spans ? <Alert tone="warning" title={t('inventory:ledger.rangeHint')} /> : null}
      {startMonthKnown === null || !itemId ? null : (
        <ItemStockLedger
          itemId={itemId}
          enabled={!spans}
          params={{ from: range.dateFrom, to: range.dateTo, godownId, page, pageSize }}
          onPageChange={(p) => update((next) => (p <= 1 ? next.delete('page') : next.set('page', String(p))))}
          onPageSizeChange={(size) =>
            update((next) => {
              next.set('pageSize', String(size));
              next.delete('page');
            })
          }
        />
      )}
      {canSeeValues && itemId ? <EditItemValuationMethod itemId={itemId} /> : null}
    </div>
  );
}
