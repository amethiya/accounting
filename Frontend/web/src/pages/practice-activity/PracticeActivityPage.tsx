import { ScrollText } from 'lucide-react';
import { useMemo, useState } from 'react';

import {
  hasActiveAuditFilters,
  resolveAuditRange,
  toAuditApiFilters,
  useAuditFacets,
  useAuditLabels,
  useAuditList,
} from '../../entities/audit-entry/index.js';
import { ExportAuditLogButton } from '../../features/export-audit-log/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { ApiErrorState, Button, EmptyState, PageHeader, Pagination } from '../../shared/ui/index.js';
import { AuditEntryDrawer, AuditLogFilters, AuditLogTable, useAuditUrlFilters } from '../../widgets/audit-log/index.js';

/**
 * Practice, Activity log (T-4712 D4): who changed what in the firm (team, engagements, firm settings). Filters live in the URL; the table is server-paged;
 * an entry opens in a drawer with its field-by-field before and after; Export (audit.export) confirms first.
 * The route is guarded by practice mode and `audit.view`; the server returns firm rows only and stays the authority.
 */
export function PracticeActivityPage() {
  const { t } = useAppTranslation('audit');
  const labels = useAuditLabels();
  const { state, page, pageSize, setFilters, clearFilters, setPage, setPageSize } = useAuditUrlFilters();
  // The firm has no single company, so the financial-year preset uses the Indian default (April).
  const startMonth = 4;
  const [openId, setOpenId] = useState<string | null>(null);

  const filters = useMemo(() => toAuditApiFilters(state, startMonth), [state, startMonth]);
  const range = useMemo(() => resolveAuditRange(state, startMonth), [state, startMonth]);
  const facets = useAuditFacets(range);
  const list = useAuditList({ ...filters, page, pageSize });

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
    if (state.user) lines.push({ label: t('filter.user'), value: facets.data?.actors.find((a) => a.id === state.user)?.name ?? facets.data?.actors.find((a) => a.id === state.user)?.email ?? state.user });
    if (state.area) lines.push({ label: t('filter.area'), value: labels.area(state.area) });
    if (state.action) lines.push({ label: t('filter.action'), value: labels.action(state.action) });
    if (state.entityType) lines.push({ label: t('filter.entityType'), value: labels.entityType(state.entityType) });
    if (state.entityId) lines.push({ label: t('filter.entityId'), value: state.entityId });
    if (state.requestId) lines.push({ label: t('filter.sameAction'), value: state.requestId });
    return lines;
  }, [t, labels, filters, state, facets.data]);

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
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('activity.title')}
        description={t('activity.description')}
        primaryAction={<ExportAuditLogButton filters={filters} summary={summary} />}
      />

      <AuditLogFilters
        state={state}
        onChange={setFilters}
        onClear={clearFilters}
        facets={facets.data}
        {...(list.data ? { resultCount: t('resultCount', { count: list.data.total }) } : {})}
      />

      {list.isError && !list.data ? (
        <ApiErrorState error={list.error} onRetry={() => void list.refetch()} what={t('what')} />
      ) : (
        <>
          <AuditLogTable
            rows={rows}
            loading={list.isPending}
            refreshing={list.isPlaceholderData}
            onOpen={(entry) => setOpenId(entry.id)}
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
        </>
      )}

      <AuditEntryDrawer
        entryId={openId}
        onClose={() => setOpenId(null)}
        onPrevious={openIndex > 0 ? () => setOpenId(rows[openIndex - 1]?.id ?? null) : undefined}
        onNext={openIndex >= 0 && openIndex < rows.length - 1 ? () => setOpenId(rows[openIndex + 1]?.id ?? null) : undefined}
        onShowSameRequest={(requestId) => {
          setFilters({ requestId });
          setOpenId(null);
        }}
      />
    </div>
  );
}
