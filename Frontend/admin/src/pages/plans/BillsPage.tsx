import type { BillingInvoiceView } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { ReceiptText, SearchX } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { BillActions } from './BillActions.js';
import { LoadFailed, PlansFrame } from './PlansFrame.js';
import { BILLING_KEY, BillFacts, BillStatusChip } from '../../entities/billing/index.js';
import { listBills } from '../../shared/api/index.js';
import type { BillFilter } from '../../shared/api/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { DataTable, Drawer, EmptyState, FilterBar, Pagination, SegmentedControl } from '../../shared/ui/index.js';
import type { DataTableProps } from '../../shared/ui/index.js';

const FILTERS: BillFilter[] = ['open', 'overdue', 'paid', 'void'];

/** `/plans/bills`: every bill, newest first; a row opens it. */
export function BillsPage() {
  const { t } = useAppTranslation('plans');
  const [search, setSearch] = useState('');
  // The home page links here with a filter already set.
  const [linked] = useSearchParams();
  const [status, setStatus] = useState<BillFilter | 'all'>(FILTERS.find((f) => f === linked.get('status')) ?? 'all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [openId, setOpenId] = useState<string | null>(null);
  const q = useDeferredValue(search.trim());
  const params = { page, pageSize, search: q, ...(status === 'all' ? {} : { status }) };
  const query = useQuery({ queryKey: [...BILLING_KEY, 'bills', params], queryFn: ({ signal }) => listBills(params, signal), placeholderData: (previous) => previous });
  const open = query.data?.data.find((b) => b.id === openId);

  const columns = useMemo<DataTableProps<BillingInvoiceView>['columns']>(
    () => [
      { id: 'number', header: t('bills.number'), meta: { mobile: 'title' }, cell: ({ row }) => <span className="font-medium text-text">{row.original.number}</span> },
      { id: 'customer', header: t('bills.customer'), meta: { mobile: 'subtitle' }, cell: ({ row }) => row.original.subject.name },
      { id: 'plan', header: t('bills.plan'), meta: { mobile: 'detail' }, cell: ({ row }) => row.original.planName },
      { id: 'issued', header: t('bills.issued'), meta: { kind: 'date', mobile: 'detail' }, cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.issuedOn)}</span> },
      { id: 'due', header: t('bills.due'), meta: { kind: 'date', mobile: 'detail' }, cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.dueOn)}</span> },
      { id: 'total', header: t('bills.total'), meta: { kind: 'money', mobile: 'detail' }, cell: ({ row }) => <span className="tabular-nums">{formatMoney(row.original.total)}</span> },
      { id: 'status', header: t('bills.status'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => <BillStatusChip bill={row.original} /> },
    ],
    [t],
  );

  return (
    <PlansFrame tab="bills">
      <FilterBar
        search={{
          value: search,
          onChange: (v) => {
            setSearch(v);
            setPage(1);
          },
          placeholder: t('bills.search'),
        }}
      >
        <SegmentedControl
          aria-label={t('bills.filter')}
          value={status}
          onValueChange={(v) => {
            setStatus(v as BillFilter | 'all');
            setPage(1);
          }}
          options={[{ value: 'all', label: t('bills.all') }, ...FILTERS.map((s) => ({ value: s, label: t(`bills.statuses.${s}`) }))]}
        />
      </FilterBar>
      {query.isError ? (
        <LoadFailed query={query} />
      ) : (
        <>
          <DataTable<BillingInvoiceView>
            tableId="admin-bills"
            columns={columns}
            data={query.data?.data ?? []}
            loading={query.isLoading}
            sort={null}
            onSortChange={() => undefined}
            getRowId={(b) => b.id}
            onRowClick={(b) => setOpenId(b.id)}
            maxHeight="none"
            emptyState={
              q !== '' || status !== 'all' ? (
                <EmptyState variant="search" icon={SearchX} title={t('bills.noMatch')} />
              ) : (
                <EmptyState variant="inline" icon={ReceiptText} title={t('bills.empty')} description={t('bills.emptyHint')} />
              )
            }
          />
          {query.data && query.data.total > 0 ? (
            <Pagination page={page} pageSize={pageSize} total={query.data.total} totalPages={query.data.totalPages} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
          ) : null}
        </>
      )}
      <Drawer open={open !== undefined} onOpenChange={(o) => (o ? undefined : setOpenId(null))} title={open?.number ?? ''} footer={open ? <BillActions bill={open} /> : undefined}>
        {open ? (
          <div className="flex flex-col gap-4">
            <BillStatusChip bill={open} />
            <BillFacts bill={open} />
          </div>
        ) : null}
      </Drawer>
    </PlansFrame>
  );
}
