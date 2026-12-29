import { EWAY_BILL_FILE_MAX, EWAY_BILL_STATUSES } from '@books/shared';
import type { EwayBillRow, EwayBillStatus } from '@books/shared';
import { FileDown, Settings2, Truck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { EwayBillDrawer } from './EwayBillDrawer.js';
import { EwaySetupPanel } from './EwaySetupPanel.js';
import { downloadEwayFile, getEwaySetup, listEwayBills } from '../../shared/api/eway-bills.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { stateName, translateApiError, useGstTranslation } from '../../shared/i18n/index.js';
import { addDaysIso, formatDate, isIsoDate, todayIso } from '../../shared/lib/dates.js';
import { saveBlob } from '../../shared/lib/download.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, Button, PageHeader, RecordTable, SegmentedControl, Skeleton, StatusChip, col, toast } from '../../shared/ui/index.js';

const TONE = { needed: 'warning', ready: 'info', done: 'success', not_needed: 'neutral' } as const;
const VIEWS = ['sales_invoice', 'delivery_challan', 'setup'] as const;
const FILTERS = ['view', 'status', 'from', 'to', 'document'] as const;
const NO_SORT = [] as const;
/** Goods move within days of the invoice, so the page opens on the last month. */
const DAYS = 30;

/** `/gst/eway-bills` (T-6706): invoices whose goods need an e-way bill, the file for the portal, and the numbers that come back. */
export function EwayBillsPage() {
  const { t } = useGstTranslation();
  const list = useListQueryParams({ allowedSortKeys: NO_SORT, filterKeys: FILTERS });
  const { filters } = list;
  const view = VIEWS.find((v) => v === filters['view']) ?? 'sales_invoice';
  const status: EwayBillStatus = EWAY_BILL_STATUSES.find((s) => s === filters['status']) ?? 'needed';
  const to = isIsoDate(filters['to']) ? filters['to'] : todayIso();
  const from = isIsoDate(filters['from']) ? filters['from'] : addDaysIso(to, -DAYS);
  // Another page may link straight to one document.
  const [documentId, setDocumentId] = useState<string | null>(filters['document'] ?? null);
  const canExport = usePermission('ewaybill.export');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const setup = useModuleQuery(['eway-bills', 'setup'], getEwaySetup);
  const params = { from, to, docType: view === 'setup' ? ('sales_invoice' as const) : view, status, search: list.search || undefined, page: list.page, pageSize: list.pageSize };
  const query = useModuleQuery(['eway-bills', 'list', params], (signal) => listEwayBills(params, signal), view !== 'setup');
  const file = useModuleMutation(downloadEwayFile);
  const counts = query.data?.counts;
  const clean = new Set((query.data?.data ?? []).filter((r) => r.problems.length === 0).map((r) => r.documentId));
  const chosen = [...selected].filter((id) => clean.has(id));

  const go = (patch: Record<string, string | null>) => {
    setSelected(new Set());
    list.setFilters(patch);
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        icon={Truck}
        title={t('gst:eway.title')}
        description={t('gst:eway.description')}
        breadcrumbs={
          <Link to="/gst" className="text-sm text-primary underline underline-offset-2">
            {t('gst:settings.back')}
          </Link>
        }
        actions={
          view === 'setup' ? null : (
            <Button variant="outline" onClick={() => go({ view: 'setup' })}>
              <Settings2 aria-hidden="true" className="h-4 w-4" />
              {t('gst:eway.setup')}
            </Button>
          )
        }
      />
      <SegmentedControl aria-label={t('gst:eway.show')} options={VIEWS.map((v) => ({ value: v, label: t(`gst:eway.view.${v}`) }))} value={view} onValueChange={(v) => go({ view: v === 'sales_invoice' ? null : v, status: null })} />

      {setup.isError ? <ApiErrorState error={setup.error} onRetry={() => void setup.refetch()} what={t('gst:eway.title')} /> : null}
      {view === 'setup' ? (
        setup.data ? (
          <EwaySetupPanel setup={setup.data} />
        ) : setup.isLoading ? (
          <Skeleton className="h-64" />
        ) : null
      ) : (
        <>
          {setup.data?.connection.on ? (
            <Alert tone={setup.data.connection.practice ? 'warning' : 'info'} title={t(setup.data.connection.practice ? 'gst:connect.practiceNote' : 'gst:connect.liveNote')} />
          ) : (
            <Alert tone="info" title={t('gst:eway.portalNote')} />
          )}
          <RecordTable<EwayBillRow>
            tableId="gst.eway.bills"
            query={query}
            list={list}
            what={t('gst:eway.title')}
            searchPlaceholder={t('gst:eway.search')}
            filterFields={[{ type: 'daterange', from: 'from', to: 'to', label: t('gst:eway.dates') }]}
            getRowId={(r) => r.documentId}
            onRowClick={(r) => setDocumentId(r.documentId)}
            emptyTitle={t(`gst:eway.empty.${status}`)}
            emptyBody={t('gst:eway.emptyBody', { from: formatDate(from), to: formatDate(to) })}
            toolbarStart={
              <SegmentedControl
                aria-label={t('gst:eway.field.status')}
                options={EWAY_BILL_STATUSES.map((s) => ({ value: s, label: counts ? `${t(`gst:eway.status.${s}`)} (${counts[s]})` : t(`gst:eway.status.${s}`) }))}
                value={status}
                onValueChange={(s) => go({ status: s === 'needed' ? null : s })}
              />
            }
            {...(status === 'ready' && canExport
              ? {
                  selection: {
                    selectedIds: selected,
                    onSelectedIdsChange: setSelected,
                    getRowLabel: (r: EwayBillRow) => t('gst:eway.selectRow', { number: r.number ?? '' }),
                    selectAllLabel: t('gst:eway.selectAll'),
                  },
                }
              : {})}
            notice={
              selected.size > 0 ? (
                <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface-muted p-3" role="region" aria-label={t('gst:eway.fileTitle')}>
                  <p role="status" className="text-sm font-medium">
                    {t('gst:eway.inFile', { count: chosen.length })}
                    {chosen.length < selected.size ? ` ${t('gst:eway.leftOut', { count: selected.size - chosen.length })}` : ''}
                  </p>
                  <Button
                    size="sm"
                    loading={file.isPending}
                    disabled={chosen.length === 0 || chosen.length > EWAY_BILL_FILE_MAX}
                    onClick={() =>
                      file.mutate(chosen, {
                        onSuccess: (f) => {
                          saveBlob(f.blob, f.contentDisposition, 'eway-bills.json');
                          setSelected(new Set());
                          toast({ tone: 'success', title: t('gst:eway.fileMade') });
                        },
                        onError: (e) => toast({ tone: 'danger', title: translateApiError(e) }),
                      })
                    }
                  >
                    <FileDown aria-hidden="true" className="h-4 w-4" />
                    {t('gst:eway.download')}
                  </Button>
                </div>
              ) : undefined
            }
            columns={[
              col('number', t('gst:eway.col.document'), (r) => <span className="font-medium">{r.number}</span>, { mobile: 'title' }),
              col('date', t('gst:eway.col.date'), (r) => formatDate(r.date), { kind: 'date' }),
              col('customer', t('gst:eway.col.customer'), (r) => r.customerName, { mobile: 'subtitle' }),
              col('to', t('gst:eway.col.to'), (r) => stateName(t, r.toStateCode)),
              col('value', t('gst:eway.col.value'), (r) => formatMoney(r.value), { kind: 'money' }),
              ...(status === 'done'
                ? [
                    col<EwayBillRow>('eway', t('gst:eway.field.number'), (r) => r.ewayNumber ?? ''),
                    col<EwayBillRow>('valid', t('gst:eway.field.validUntil'), (r) =>
                      r.validUntil ? r.validUntil < todayIso() ? <StatusChip tone="neutral">{t('gst:eway.expired', { date: formatDate(r.validUntil) })}</StatusChip> : formatDate(r.validUntil) : '',
                    ),
                  ]
                : []),
              col('status', t('gst:eway.field.status'), (r) =>
                r.problems.length > 0 && r.status !== 'done' && r.status !== 'not_needed' ? (
                  <StatusChip tone="danger">{t('gst:eway.toFix')}</StatusChip>
                ) : r.practice ? (
                  <StatusChip tone="warning">{t('gst:connect.practice')}</StatusChip>
                ) : (
                  <StatusChip tone={TONE[r.status]}>{t(r.fileMadeAt && r.status === 'ready' ? 'gst:eway.status.fileMade' : `gst:eway.status.${r.status}`)}</StatusChip>
                ),
                { kind: 'status' },
              ),
            ]}
          />
        </>
      )}
      {setup.data ? <EwayBillDrawer documentId={documentId} setup={setup.data} onClose={() => setDocumentId(null)} /> : null}
    </div>
  );
}
