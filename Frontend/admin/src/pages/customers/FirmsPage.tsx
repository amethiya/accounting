import type { AdminFirm, FirmHealth } from '@books/shared';
import { firmHealth } from '@books/shared';
import { BookUser, Plus, SearchX } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { PlatformOnly } from './PlatformOnly.js';
import { useUrlFilter } from './useUrlFilter.js';
import { HealthChip, PlanCell, useFirms } from '../../entities/customer/index.js';
import { usePartnerList } from '../../entities/partner/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Button, DataTable, EmptyState, FilterBar, PageContainer, PageHeader, SegmentedControl } from '../../shared/ui/index.js';
import type { DataTableProps } from '../../shared/ui/index.js';
import { PagedList, useListControls } from '../../widgets/customer-tables/index.js';

type Column = DataTableProps<AdminFirm>['columns'][number];
const ALL = 'all';

function Firms() {
  const { t } = useAppTranslation('customers');
  const navigate = useNavigate();
  // The server says whether this person may bring in a new firm; it is the same answer the Partners page uses.
  const canAdd = usePartnerList({ page: 1, pageSize: 1, search: '' }).data?.canOnboard ?? false;
  const seesActivity = usePermission('audit.view');
  const [health, setHealth] = useUrlFilter<FirmHealth>('health', firmHealth.options);
  const list = useListControls();
  const query = useFirms({ ...list.params, health: seesActivity ? health : undefined }, true);
  const visible = query.data?.visible;

  const columns = useMemo<Column[]>(() => {
    const all: (Column | null)[] = [
      {
        id: 'name',
        header: t('firms.name'),
        meta: { mobile: 'title', sortKey: 'name' },
        cell: ({ row }) => (
          <span className="flex min-w-0 flex-col">
            <span className="font-medium text-text">{row.original.name}</span>
            {row.original.owner ? <span className="text-xs text-text-muted">{row.original.owner.fullName}</span> : null}
          </span>
        ),
      },
      { id: 'clients', header: t('firms.clients'), meta: { kind: 'number', mobile: 'detail', sortKey: 'clients' }, cell: ({ row }) => row.original.clientCount },
      { id: 'team', header: t('firms.team'), meta: { kind: 'number', mobile: 'detail', sortKey: 'team' }, cell: ({ row }) => row.original.teamCount },
      visible?.plans ? { id: 'plan', header: t('firms.plan'), meta: { mobile: 'detail' }, cell: ({ row }) => <PlanCell plan={row.original.plan} /> } : null,
      visible?.activity
        ? {
            id: 'lastActive',
            header: t('firms.lastUsed'),
            meta: { kind: 'date', mobile: 'detail', sortKey: 'lastActive' },
            cell: ({ row }) => <span className="tabular-nums">{row.original.lastActiveOn ? formatDate(row.original.lastActiveOn) : t('never')}</span>,
          }
        : null,
      visible?.activity ? { id: 'health', header: t('firms.health'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => (row.original.health ? <HealthChip health={row.original.health} /> : null) } : null,
      { id: 'joined', header: t('firms.joined'), meta: { kind: 'date', mobile: 'detail', sortKey: 'createdAt' }, cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.createdAt)}</span> },
    ];
    return all.filter((column) => column !== null);
  }, [t, visible?.plans, visible?.activity]);

  return (
    <PageContainer width="wide">
      <PageHeader
        icon={BookUser}
        title={t('firms.title')}
        description={t('firms.description')}
        {...(canAdd
          ? {
              primaryAction: (
                <Button asChild>
                  <Link to="/partners/new">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    {t('firms.add')}
                  </Link>
                </Button>
              ),
            }
          : {})}
      />
      <FilterBar
        search={{ value: list.search, onChange: list.setSearch, placeholder: t('firms.search') }}
        {...(seesActivity
          ? {
              quick: (
                <SegmentedControl
                  aria-label={t('firms.healthFilter')}
                  value={health ?? ALL}
                  onValueChange={(v) => {
                    setHealth(firmHealth.options.find((h) => h === v));
                    list.firstPage();
                  }}
                  options={[{ value: ALL, label: t('all') }, ...firmHealth.options.map((h) => ({ value: h, label: t(`health.${h}`) }))]}
                />
              ),
            }
          : {})}
      />
      <PagedList query={query} onPage={list.setPage} onPageSize={list.setPageSize}>
        <DataTable<AdminFirm>
          tableId="admin-firms"
          columns={columns}
          data={query.data?.data ?? []}
          loading={query.isLoading}
          sort={list.sort}
          onSortChange={list.setSort}
          getRowId={(f) => f.id}
          onRowClick={(f) => navigate(`/firms/${f.id}`)}
          maxHeight="none"
          emptyState={
            list.params.search || health ? (
              <EmptyState variant="search" icon={SearchX} title={t('noMatch')} description={t('noMatchHint')} />
            ) : (
              <EmptyState variant="inline" icon={BookUser} title={t('firms.empty')} description={t('firms.emptyHint')} />
            )
          }
        />
      </PagedList>
    </PageContainer>
  );
}

/** `/firms` (M46): every accounting firm with its size, plan and how recently it used the app. */
export function FirmsPage() {
  const { t } = useAppTranslation('customers');
  return (
    <PlatformOnly permission="company.view" icon={BookUser} title={t('firms.title')}>
      <Firms />
    </PlatformOnly>
  );
}
