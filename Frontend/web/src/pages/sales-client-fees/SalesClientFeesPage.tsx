import { CLIENT_FEE_INVOICES_MAX } from '@books/shared';
import type { ClientFeeView } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { useClientFees } from '../../entities/billing/index.js';
import { SalesItemCombobox, invoicePath } from '../../entities/sales-document/index.js';
import type { SalesItemOption } from '../../entities/sales-document/index.js';
import { invoiceClientFees } from '../../shared/api/billing.js';
import { salesKeys } from '../../shared/api/sales.js';
import { useCompanyKey } from '../../shared/hooks/useCompanyKey.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useSalesTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, Button, DataTable, EmptyState, FormField, ReportErrorState, SegmentedControl, StatusChip, tablePages, toast } from '../../shared/ui/index.js';

const NO_SORT = [] as const;
const FILTERS = ['status'] as const;

/**
 * `/sales/client-fees` (M43, Q-PLAN-06 A): the bills a partner sent its clients, turned into draft sales invoices in the
 * partner's own books. The tax comes from the item the user picks; nothing is posted here.
 */
export function SalesClientFeesPage() {
  const { t } = useSalesTranslation();
  const companyKey = useCompanyKey();
  const queryClient = useQueryClient();
  const canInvoice = usePermission('sales.create');
  const params = useListQueryParams({ allowedSortKeys: NO_SORT, filterKeys: FILTERS });
  const status = params.filters['status'] === 'invoiced' ? 'invoiced' : 'waiting';
  const query = useClientFees({ status, page: params.page, pageSize: params.pageSize });
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [item, setItem] = useState<SalesItemOption | null>(null);
  const [tried, setTried] = useState(false);
  const rows = query.data?.data ?? [];
  const itemError = item === null ? 'sales:clientFees.itemRequired' : item.itemType !== 'service' ? 'sales:clientFees.itemService' : null;
  const tooMany = selected.size > CLIENT_FEE_INVOICES_MAX;

  const columns = useMemo<ColumnDef<ClientFeeView, unknown>[]>(
    () => [
      { id: 'client', header: t('sales:clientFees.col.client'), accessorFn: (row) => row.clientName, meta: { kind: 'text', label: t('sales:clientFees.col.client'), mobile: 'title' } },
      { id: 'bill', header: t('sales:clientFees.col.bill'), accessorFn: (row) => row.billNumber, meta: { kind: 'text', label: t('sales:clientFees.col.bill'), mobile: 'subtitle' } },
      { id: 'plan', header: t('sales:clientFees.col.plan'), accessorFn: (row) => row.planName, meta: { kind: 'text', label: t('sales:clientFees.col.plan'), mobile: 'detail' } },
      {
        id: 'period',
        header: t('sales:clientFees.col.period'),
        accessorFn: (row) => row.periodStart ?? '',
        cell: ({ row: { original: r } }) => (r.periodStart && r.periodEnd ? `${formatDate(r.periodStart)} – ${formatDate(r.periodEnd)}` : '—'),
        meta: { kind: 'text', label: t('sales:clientFees.col.period'), mobile: 'detail' },
      },
      {
        id: 'subtotal',
        header: t('sales:clientFees.col.fee'),
        accessorFn: (row) => row.subtotal,
        cell: ({ row }) => <span className="tabular-nums">{formatMoney(row.original.subtotal)}</span>,
        meta: { kind: 'number', label: t('sales:clientFees.col.fee'), mobile: 'detail' },
      },
      ...(status === 'waiting'
        ? []
        : [
            {
              id: 'invoice',
              header: t('sales:clientFees.col.invoice'),
              accessorFn: (row) => row.invoice?.number ?? '',
              cell: ({ row: { original: r } }) =>
                r.invoice ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <Link to={invoicePath(r.invoice.id)} className="font-medium text-primary underline-offset-2 hover:underline">
                      {r.invoice.number ?? t('sales:list.draft')}
                    </Link>
                    <span className="tabular-nums text-text-muted">{formatMoney(r.invoice.total)}</span>
                    {r.billStatus === 'void' ? <StatusChip tone="warning">{t('sales:clientFees.billCancelled')}</StatusChip> : null}
                  </span>
                ) : (
                  '—'
                ),
              meta: { kind: 'text', label: t('sales:clientFees.col.invoice'), mobile: 'detail' },
            } satisfies ColumnDef<ClientFeeView, unknown>,
          ]),
    ],
    [t, status],
  );

  const make = useMutation({
    mutationFn: (itemId: string) => invoiceClientFees({ billIds: [...selected], itemId }),
    onSuccess: (count) => {
      setSelected(new Set());
      setTried(false);
      void queryClient.invalidateQueries({ queryKey: salesKeys.company(companyKey) });
      toast({ tone: 'success', title: t('sales:clientFees.made', { count }) });
    },
    // Someone else may have invoiced one of them: show the list as it is now.
    onError: () => void query.refetch(),
  });

  if (query.data && !query.data.isHouseCompany) return <EmptyState title={t('sales:clientFees.notHouseTitle')} description={t('sales:clientFees.notHouseBody')} />;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-muted">{t('sales:clientFees.intro')}</p>
      
      {make.error ? <Alert tone="danger" title={translateApiError(make.error)} /> : null}
      <DataTable
        columns={columns}
        data={rows}
        loading={query.isLoading}
        getRowId={(row) => row.billId}
        tableId="sales.clientFees"
        {...(status === 'waiting' && canInvoice
          ? {
              selection: {
                selectedIds: selected,
                onSelectedIdsChange: setSelected,
                getRowLabel: (row: ClientFeeView) => t('sales:clientFees.selectRow', { number: row.billNumber, client: row.clientName }),
                selectAllLabel: t('sales:clientFees.selectAll'),
              },
            }
          : {})}
        emptyState={<EmptyState title={t(`sales:clientFees.empty.${status}`)} />}
        resultCount={query.data ? t('sales:list.resultCount', { count: query.data.total }) : undefined}
        error={
          query.error ? (
            <ReportErrorState error={query.error} onRetry={() => void query.refetch()} what={t('sales:clientFees.what')} />
          ) : undefined
        }
        toolbarStart={
          <SegmentedControl
            aria-label={t('sales:clientFees.show')}
            options={(['waiting', 'invoiced'] as const).map((value) => ({ value, label: t(`sales:clientFees.status.${value}`) }))}
            value={status}
            onValueChange={(v) => {
              setSelected(new Set());
              params.setFilter('status', v === 'invoiced' ? v : null);
            }}
          />
        }
        notice={
          selected.size > 0 ? (
            <div
              className="flex flex-col gap-3 rounded-md border border-border bg-surface-muted p-3"
              role="region"
              aria-label={t('sales:clientFees.selection')}
            >
              <p role="status" className={tooMany ? 'text-sm text-danger' : 'text-sm font-medium text-text'}>
                {tooMany
                  ? t('sales:clientFees.tooMany', { max: CLIENT_FEE_INVOICES_MAX })
                  : t('sales:clientFees.selected', { count: selected.size })}
              </p>
              <FormField
                label={t('sales:clientFees.item')}
                hint={t('sales:clientFees.itemHint')}
                required
                {...(tried && itemError ? { error: t(itemError) } : {})}
              >
                <SalesItemCombobox value={item} onChange={setItem} />
              </FormField>
              <div>
                <Button
                  type="button"
                  loading={make.isPending}
                  onClick={() => {
                    setTried(true);
                    if (item && !itemError && !tooMany) make.mutate(item.id);
                  }}
                >
                  {t('sales:clientFees.make')}
                </Button>
              </div>
            </div>
          ) : undefined
        }
        pagination={tablePages(query.data, {
          ...params,
          setPage: (page) => {
            setSelected(new Set());
            params.setPage(page);
          },
          setPageSize: (size) => {
            setSelected(new Set());
            params.setPageSize(size);
          },
        })}
      />
    </div>
  );
}
