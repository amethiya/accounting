import type { PartnerSummary } from '@books/shared';
import { Handshake, Plus, SearchX } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';

import { PartnerStatusChip, usePartnerList } from '../../entities/partner/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Alert, Button, DataTable, EmptyState, FilterBar, PageContainer, PageHeader, Pagination } from '../../shared/ui/index.js';
import type { DataTableProps } from '../../shared/ui/index.js';

type Columns = DataTableProps<PartnerSummary>['columns'];

/** `/partners` (M44): every partner firm with its address and size. A partner's own people go straight to their firm. */
export function PartnerListPage() {
  const { t } = useAppTranslation('partners');
  const navigate = useNavigate();
  const canView = usePermission('company.view');
  const scope = useSessionStore((s) => s.defaultScope);
  const ownPartnerId = scope?.scopeType === 'partner' ? scope.scopeId : null;
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const q = useDeferredValue(search);
  const query = usePartnerList({ page, pageSize, search: q }, canView && ownPartnerId === null);

  const columns = useMemo<Columns>(
    () => [
      {
        id: 'name',
        header: t('list.name'),
        meta: { mobile: 'title' },
        cell: ({ row }) => (
          <span className="flex min-w-0 flex-col">
            <span className="font-medium text-text">{row.original.name}</span>
            <span className="text-xs text-text-muted">{row.original.brand?.name ?? t('list.noBrand')}</span>
          </span>
        ),
      },
      { id: 'address', header: t('list.address'), meta: { mobile: 'subtitle' }, cell: ({ row }) => <span className="break-all">{row.original.portalUrl}</span> },
      {
        id: 'clients',
        header: t('list.clients'),
        meta: { kind: 'number', mobile: 'detail' },
        cell: ({ row }) => row.original.activeClientCount,
      },
      { id: 'status', header: t('list.status'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => <PartnerStatusChip status={row.original.status} /> },
      {
        id: 'joined',
        header: t('list.joined'),
        meta: { kind: 'date', mobile: 'detail' },
        cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.createdAt)}</span>,
      },
    ],
    [t],
  );

  if (canView && ownPartnerId) return <Navigate to={`/partners/${ownPartnerId}`} replace />;
  const canOnboard = query.data?.canOnboard ?? false;
  const header = (
    <PageHeader
      icon={Handshake}
      title={t('title')}
      description={t('description')}
      {...(canOnboard
        ? {
            primaryAction: (
              <Button asChild>
                <Link to="/partners/new">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t('list.add')}
                </Link>
              </Button>
            ),
          }
        : {})}
    />
  );
  if (!canView) {
    return (
      <PageContainer width="wide">
        {header}
        <EmptyState title={t('noAccess.title')} description={t('noAccess.description')} />
      </PageContainer>
    );
  }

  return (
    <PageContainer width="wide">
      {header}
      {query.data && !canOnboard ? <Alert tone="info" title={t('list.cannotAdd')} description={t('list.cannotAddHint')} /> : null}
      <FilterBar
        search={{
          value: search,
          onChange: (value) => {
            setSearch(value);
            setPage(1);
          },
          placeholder: t('list.search'),
        }}
      />
      {query.isError ? (
        <>
          <Alert tone="danger" title={t('loadFailed')} description={translateApiError(query.error)} />
          <div>
            <Button variant="secondary" onClick={() => void query.refetch()}>
              {t('retry')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <DataTable<PartnerSummary>
            tableId="admin-partners"
            columns={columns}
            data={query.data?.data ?? []}
            loading={query.isLoading}
            sort={null}
            onSortChange={() => undefined}
            getRowId={(p) => p.id}
            onRowClick={(p) => navigate(`/partners/${p.id}`)}
            maxHeight="none"
            emptyState={
              q.trim() !== '' ? (
                <EmptyState variant="search" icon={SearchX} title={t('list.noMatch')} description={t('list.noMatchHint')} />
              ) : (
                <EmptyState variant="inline" icon={Handshake} title={t('list.empty')} description={t('list.emptyHint')} />
              )
            }
          />
          {query.data && query.data.total > pageSize ? (
            <Pagination
              page={query.data.page}
              pageSize={query.data.pageSize}
              total={query.data.total}
              totalPages={query.data.totalPages}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          ) : null}
        </>
      )}
    </PageContainer>
  );
}
