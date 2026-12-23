import type { BillingInvoiceView } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { ReceiptText, SearchX } from 'lucide-react';
import { useMemo, useState } from 'react';

import { BillActions } from './BillActions.js';
import { LoadFailed, PlansFrame } from './PlansFrame.js';
import { BILLING_KEY, BillFacts, BillStatusChip } from '../../entities/billing/index.js';
import { listBills } from '../../shared/api/index.js';
import type { BillFilter } from '../../shared/api/index.js';
import { useListControls } from '../../shared/hooks/useListControls.js';
import { useUrlFilter } from '../../shared/hooks/useUrlFilter.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { DataTable, Drawer, EmptyState, SegmentedControl } from '../../shared/ui/index.js';
import type { DataTableProps } from '../../shared/ui/index.js';

const FILTERS: BillFilter[] = ['open', 'overdue', 'paid', 'void'];
const ALL = 'all';

/** `/plans/bills`: every bill, newest first; a row opens it. */
export function BillsPage() {
  const { t } = useAppTranslation('plans');
  const list = useListControls(50);
  // In the address, because the home page links here with a filter already set.
  const [status, setStatus] = useUrlFilter<BillFilter>('status', FILTERS);
  const [openId, setOpenId] = useState<string | null>(null);
  const { page, pageSize, search = '' } = list.params;
  const params = { page, pageSize, search, ...(status ? { status } : {}) };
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
          <DataTable<BillingInvoiceView>
            tableId="admin-bills"
            columns={columns}
            {...list.table(query, t('bills.search'), <LoadFailed query={query} />)}
            toolbarStart={
              <SegmentedControl
                aria-label={t('bills.filter')}
                value={status ?? ALL}
                onValueChange={(v) => {
                  setStatus(FILTERS.find((f) => f === v));
                  list.firstPage();
                }}
                options={[{ value: ALL, label: t('bills.all') }, ...FILTERS.map((s) => ({ value: s, label: t(`bills.statuses.${s}`) }))]}
              />
            }
            getRowId={(b) => b.id}
            onRowClick={(b) => setOpenId(b.id)}
            maxHeight="none"
            emptyState={
              search !== '' || status ? (
                <EmptyState variant="search" icon={SearchX} title={t('bills.noMatch')} />
              ) : (
                <EmptyState variant="inline" icon={ReceiptText} title={t('bills.empty')} description={t('bills.emptyHint')} />
              )
            }
          />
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
