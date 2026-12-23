import type { AdminBusiness } from '@books/shared';
import { Building2, SearchX } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';

import { PagedList } from './ListState.js';
import type { ListControls } from './useListControls.js';
import { PlanCell, useBusinesses } from '../../entities/customer/index.js';
import { PartnerStatusChip } from '../../entities/partner/index.js';
import type { BusinessFilters } from '../../shared/api/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { DataTable, EmptyState } from '../../shared/ui/index.js';
import type { DataTableProps } from '../../shared/ui/index.js';

/** Businesses and who keeps their books. On a firm's own page the accountant column would repeat itself, so it is left out. */
export function BusinessTable({ list, filters = {}, onFirmPage = false }: { list: ListControls; filters?: Pick<BusinessFilters, 'firmId' | 'status'>; onFirmPage?: boolean }) {
  const { t } = useAppTranslation('customers');
  const query = useBusinesses({ ...list.params, ...filters }, true);
  const showPlan = query.data?.visible.plans ?? false;
  const columns = useMemo<DataTableProps<AdminBusiness>['columns']>(
    () => [
      {
        id: 'name',
        header: t('businesses.name'),
        meta: { mobile: 'title', sortKey: 'name' },
        cell: ({ row }) => (
          <span className="flex min-w-0 flex-col">
            <span className="font-medium text-text">{row.original.name}</span>
            {row.original.city ? <span className="text-xs text-text-muted">{row.original.city}</span> : null}
          </span>
        ),
      },
      ...(onFirmPage
        ? []
        : [
            {
              id: 'firm',
              header: t('businesses.firm'),
              meta: { mobile: 'subtitle' },
              cell: ({ row }: { row: { original: AdminBusiness } }) =>
                row.original.firm ? (
                  <Link className="text-primary hover:underline" to={`/firms/${row.original.firm.id}`}>
                    {row.original.firm.name}
                  </Link>
                ) : (
                  <span className="text-text-muted">{t('businesses.onItsOwn')}</span>
                ),
            } as const,
          ]),
      { id: 'users', header: t('businesses.users'), meta: { kind: 'number', mobile: 'detail' }, cell: ({ row }) => row.original.userCount },
      ...(showPlan
        ? [{ id: 'plan', header: t('firms.plan'), meta: { mobile: 'detail' }, cell: ({ row }: { row: { original: AdminBusiness } }) => <PlanCell plan={row.original.plan} /> } as const]
        : []),
      { id: 'status', header: t('businesses.status'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => <PartnerStatusChip status={row.original.status} /> },
      { id: 'joined', header: t('firms.joined'), meta: { kind: 'date', mobile: 'detail', sortKey: 'createdAt' }, cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.createdAt)}</span> },
    ],
    [t, showPlan, onFirmPage],
  );
  const filtered = Boolean(list.params.search ?? filters.status ?? (onFirmPage ? undefined : filters.firmId));
  return (
    <PagedList query={query} onPage={list.setPage} onPageSize={list.setPageSize}>
      <DataTable<AdminBusiness>
        tableId={onFirmPage ? 'admin-firm-businesses' : 'admin-businesses'}
        columns={columns}
        data={query.data?.data ?? []}
        loading={query.isLoading}
        sort={list.sort}
        onSortChange={list.setSort}
        getRowId={(b) => b.id}
        maxHeight="none"
        emptyState={
          filtered ? <EmptyState variant="search" icon={SearchX} title={t('noMatch')} description={t('noMatchHint')} /> : <EmptyState variant="inline" icon={Building2} title={t(onFirmPage ? 'businesses.firmEmpty' : 'businesses.empty')} />
        }
      />
    </PagedList>
  );
}
