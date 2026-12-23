import type { BrandListItem } from '@books/shared';
import { Palette, Plus, SearchX } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';

import { useBrandList } from '../../entities/brand/index.js';
import { resolveBrandAssetUrl } from '../../shared/api/brand.js';
import type { BrandStatusFilter } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import {
  Alert,
  Button,
  DataTable,
  EmptyState,
  FilterBar,
  PageContainer,
  PageHeader,
  SegmentedControl,
  StatusChip,
} from '../../shared/ui/index.js';
import type { DataTableProps } from '../../shared/ui/index.js';

type Columns = DataTableProps<BrandListItem>['columns'];

function Swatch({ color, label }: { color: string; label: string }) {
  return <span className="h-5 w-5 shrink-0 rounded-sm border border-border-strong" style={{ background: color }} title={label} role="img" aria-label={label} />;
}

/** `/branding` (T-2313 D1): every brand with its partner, swatches and status. A partner admin lands on their one brand. */
export function BrandListPage() {
  const { t } = useAppTranslation(['branding', 'common']);
  const navigate = useNavigate();
  const canView = usePermission('branding.view');
  const canCreate = usePermission('branding.create');
  const isPlatform = useSessionStore((s) => s.defaultScope?.scopeType === 'platform');
  const [status, setStatus] = useState<BrandStatusFilter>('active');
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search);
  const query = useBrandList(status, q);

  const columns = useMemo<Columns>(
    () => [
      {
        id: 'logo',
        header: t('branding:list.logo'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => (
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-surface-muted">
            <img src={resolveBrandAssetUrl(row.original.logoUrl)} alt="" className="h-8 w-8 object-contain" />
          </span>
        ),
      },
      {
        id: 'name',
        header: t('branding:list.name'),
        meta: { mobile: 'title' },
        cell: ({ row }) => (
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-text">{row.original.name}</span>
            {row.original.isPlatformDefault ? <StatusChip tone="info" size="sm" dot={false}>{t('branding:list.platformDefault')}</StatusChip> : null}
          </span>
        ),
      },
      {
        id: 'partner',
        header: t('branding:list.partner'),
        meta: { mobile: 'subtitle' },
        cell: ({ row }) =>
          row.original.partner ? <span>{row.original.partner.name}</span> : <span className="text-text-muted">{t('branding:list.unassigned')}</span>,
      },
      {
        id: 'colors',
        header: t('branding:list.colors'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => (
          <span className="flex items-center gap-1.5">
            <Swatch color={row.original.primaryLight} label={t('branding:list.lightPrimary', { value: row.original.primaryLight })} />
            <Swatch color={row.original.primaryDark} label={t('branding:list.darkPrimary', { value: row.original.primaryDark })} />
          </span>
        ),
      },
      {
        id: 'status',
        header: t('branding:list.status'),
        meta: { kind: 'status', mobile: 'detail' },
        cell: ({ row }) => (
          <StatusChip tone={row.original.status === 'active' ? 'success' : 'neutral'}>
            {t(row.original.status === 'active' ? 'branding:status.active' : 'branding:status.archived')}
          </StatusChip>
        ),
      },
      {
        id: 'updated',
        header: t('branding:list.updated'),
        meta: { kind: 'date', mobile: 'detail' },
        cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.updatedAt)}</span>,
      },
    ],
    [t],
  );

  const newBrand = isPlatform ? (
    <Button asChild disabled={!canCreate}>
      <Link to="/branding/new">
        <Plus className="h-4 w-4" aria-hidden="true" />
        {t('branding:list.newBrand')}
      </Link>
    </Button>
  ) : undefined;
  const header = (
    <PageHeader
      icon={Palette}
      title={t('branding:title')}
      description={t('branding:description')}
      {...(newBrand && canCreate ? { primaryAction: newBrand } : {})}
    />
  );

  if (!canView) {
    return (
      <PageContainer width="wide">
        <PageHeader icon={Palette} title={t('branding:title')} description={t('branding:description')} />
        <EmptyState title={t('branding:noAccess.title')} description={t('branding:noAccess.description')} />
      </PageContainer>
    );
  }

  // A partner admin has exactly one brand: go straight to it.
  const items = query.data?.items ?? [];
  if (!isPlatform && status === 'active' && q.trim() === '' && items.length === 1 && items[0]) {
    return <Navigate to={`/branding/${items[0].id}`} replace />;
  }

  return (
    <PageContainer width="wide">
      {header}
      <FilterBar search={{ value: search, onChange: setSearch, placeholder: t('branding:list.search') }}>
        <SegmentedControl
          aria-label={t('branding:list.statusFilter')}
          value={status}
          onValueChange={(v) => setStatus(v as BrandStatusFilter)}
          options={[
            { value: 'active', label: t('branding:status.active') },
            { value: 'archived', label: t('branding:status.archived') },
          ]}
        />
      </FilterBar>
      {query.isError ? (
        <>
          <Alert tone="danger" title={t('branding:loadFailed')} description={translateApiError(query.error)} />
          <div>
            <Button variant="secondary" onClick={() => void query.refetch()}>
              {t('branding:retry')}
            </Button>
          </div>
        </>
      ) : (
        <DataTable<BrandListItem>
          tableId="admin-brands"
          columns={columns}
          data={items}
          loading={query.isLoading}
          sort={null}
          onSortChange={() => undefined}
          getRowId={(b) => b.id}
          onRowClick={(b) => navigate(`/branding/${b.id}`)}
          maxHeight="none"
          emptyState={
            q.trim() !== '' ? (
              <EmptyState variant="search" icon={SearchX} title={t('branding:list.noMatch')} description={t('branding:list.noMatchHint')} />
            ) : (
              <EmptyState
                variant="inline"
                icon={Palette}
                title={status === 'active' ? t('branding:list.empty') : t('branding:list.emptyArchived')}
                {...(status === 'active' ? { description: t('branding:list.emptyHint') } : {})}
              />
            )
          }
        />
      )}
    </PageContainer>
  );
}
