import { useQuery } from '@tanstack/react-query';
import { ScrollText } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';

import { AuditEntryDrawer } from './audit/AuditEntryDrawer.js';
import { AuditFilters } from './audit/AuditFilters.js';
import { AuditTable } from './audit/AuditTable.js';
import { ExportAuditDialog } from './audit/ExportAuditDialog.js';
import { hasActiveAuditFilters, resolveAuditRange, toAuditApiFilters } from './audit/filters.js';
import { useAuditLabels } from './audit/labels.js';
import { useAuditUrlFilters } from './audit/useAuditUrlFilters.js';
import { auditKeys, getAuditFacets, listAudit } from '../../shared/api/audit.js';
import { ApiError } from '../../shared/api/client.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useSession } from '../../shared/hooks/useSession.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Alert, Button, EmptyState, PageContainer, PageHeader, Pagination } from '../../shared/ui/index.js';

/**
 * Platform > Audit log (T-4721). The trail across the platform for platform staff, or the partner's own entries for a partner
 * admin; the server decides which from the session's scope. Filters live in the URL, the table is server-paged, an entry opens
 * in a drawer with its before and after, and Export (audit.export) confirms first. Entries inside customer companies show that
 * something changed, never what (Q-AUD-02). A 403 shows the no-access state, so the page also fails closed when opened by URL.
 */
export function AuditLogPage() {
  const { t } = useAppTranslation('audit');
  const labels = useAuditLabels();
  const { defaultScope } = useSession();
  const platform = defaultScope?.scopeType === 'platform';
  const canExport = usePermission('audit.export');
  const { state, page, pageSize, setFilters, clearFilters, setPage, setPageSize } = useAuditUrlFilters();
  const [openId, setOpenId] = useState<string | null>(null);

  const filters = useMemo(() => toAuditApiFilters(state, platform), [state, platform]);
  const range = useMemo(() => resolveAuditRange(state), [state]);
  const query = { ...filters, page, pageSize };

  const facets = useQuery({
    queryKey: auditKeys.facets(range),
    queryFn: ({ signal }) => getAuditFacets(range, signal),
    staleTime: 60_000,
    placeholderData: (previous) => previous,
    retry: false,
  });
  const list = useQuery({
    queryKey: auditKeys.list(query),
    queryFn: ({ signal }) => listAudit(query, signal),
    placeholderData: (previous) => previous,
    retry: false,
  });

  const filterCompany = useCallback(
    (companyId: string) => {
      setFilters({ companyId });
      setOpenId(null);
    },
    [setFilters],
  );

  const rows = list.data?.data ?? [];
  const openIndex = openId === null ? -1 : rows.findIndex((row) => row.id === openId);
  const filtered = hasActiveAuditFilters(state);

  const summary = useMemo(() => {
    const lines: { label: string; value: string }[] = [
      {
        label: t('filter.range'),
        value:
          filters.fromDate || filters.toDate
            ? `${filters.fromDate ? formatDate(filters.fromDate) : t('export.anyTime')} - ${filters.toDate ? formatDate(filters.toDate) : t('export.anyTime')}`
            : t('export.anyTime'),
      },
    ];
    if (state.user) {
      const actor = facets.data?.actors.find((a) => a.id === state.user);
      lines.push({ label: t('filter.user'), value: actor?.name ?? actor?.email ?? state.user });
    }
    if (platform && state.scopeType) lines.push({ label: t('filter.scope'), value: labels.scope(state.scopeType) });
    if (platform && state.companyId) lines.push({ label: t('filter.company'), value: state.companyId });
    if (state.action) lines.push({ label: t('filter.action'), value: labels.action(state.action) });
    if (state.entityType) lines.push({ label: t('filter.entityType'), value: labels.entityType(state.entityType) });
    if (state.entityId) lines.push({ label: t('filter.entityId'), value: state.entityId });
    if (state.requestId) lines.push({ label: t('filter.sameAction'), value: state.requestId });
    return lines;
  }, [t, labels, filters, state, facets.data, platform]);

  const header = (
    <PageHeader
      title={t('title')}
      description={platform ? t('descriptionPlatform') : t('descriptionPartner')}
      {...(canExport ? { primaryAction: <ExportAuditDialog filters={filters} summary={summary} /> } : {})}
    />
  );

  if (list.isError && !list.data) {
    const forbidden = list.error instanceof ApiError && list.error.status === 403;
    return (
      <PageContainer width="wide">
        {header}
        {forbidden ? (
          <EmptyState icon={<ScrollText className="h-8 w-8" />} title={t('noAccessTitle')} description={t('noAccess')} />
        ) : (
          <div className="flex flex-col items-start gap-3">
            <Alert tone="danger" title={t('what')} description={translateApiError(list.error)} />
            <Button type="button" variant="secondary" onClick={() => void list.refetch()}>
              {t('retry')}
            </Button>
          </div>
        )}
      </PageContainer>
    );
  }

  const empty = (
    <EmptyState
      icon={<ScrollText className="h-8 w-8" />}
      title={t('empty.title')}
      {...(filtered
        ? {
            action: (
              <Button type="button" variant="outline" onClick={clearFilters}>
                {t('filter.clear')}
              </Button>
            ),
          }
        : {})}
    />
  );

  return (
    <PageContainer width="wide">
      {header}

      <AuditFilters
        state={state}
        onChange={setFilters}
        onClear={clearFilters}
        facets={facets.data}
        platform={platform}
        {...(list.data ? { resultCount: t('resultCount', { count: list.data.total }) } : {})}
      />

      <AuditTable
        rows={rows}
        loading={list.isPending}
        refreshing={list.isPlaceholderData}
        platform={platform}
        onOpen={(entry) => setOpenId(entry.id)}
        onFilterCompany={filterCompany}
        emptyState={empty}
      />
      {list.data && list.data.total > 0 ? (
        <Pagination
          page={list.data.page}
          pageSize={list.data.pageSize}
          total={list.data.total}
          totalPages={list.data.totalPages}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      ) : null}

      <AuditEntryDrawer
        entryId={openId}
        platform={platform}
        onClose={() => setOpenId(null)}
        onPrevious={openIndex > 0 ? () => setOpenId(rows[openIndex - 1]?.id ?? null) : undefined}
        onNext={openIndex >= 0 && openIndex < rows.length - 1 ? () => setOpenId(rows[openIndex + 1]?.id ?? null) : undefined}
        onShowSameRequest={(requestId) => {
          setFilters({ requestId });
          setOpenId(null);
        }}
        onFilterCompany={filterCompany}
      />
    </PageContainer>
  );
}
