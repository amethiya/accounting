import type { BillMatchView } from '@books/shared';
import { Link } from 'react-router-dom';

import { acceptBillDifference, listBillMatches } from '../../shared/api/procurement.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useProcurementTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity } from '../../shared/lib/money.js';
import { ApiErrorState, Can, EmptyState, Pagination, PlainTable, ReasonAction, SectionCard, SegmentedControl, Skeleton, StatusChip, TableToolbar, col } from '../../shared/ui/index.js';

const TONE = { matched: 'success', difference: 'danger', accepted: 'info' } as const;

function MatchCard({ match: m }: { match: BillMatchView }) {
  const { t } = useProcurementTranslation();
  const accept = useModuleMutation((reason: string) => acceptBillDifference(m.id, reason));
  return (
    <SectionCard
      title={m.supplier.name}
      description={`${m.number ?? t('procurement:match.draft')} · ${m.supplierBillNumber ?? '—'} · ${formatDate(m.date)} · ${formatMoney(m.total)}`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip tone={TONE[m.status]}>{t(`procurement:match.${m.status}`)}</StatusChip>
          <Link className="text-sm text-primary hover:underline" to={`/purchase/bills/${m.id}`}>
            {t('procurement:match.open')}
          </Link>
          {m.status === 'difference' ? (
            <Can permission="procurement.approve">
              <ReasonAction label={t('procurement:match.accept')} body={t('procurement:match.acceptBody')} onSubmit={(reason) => accept.mutateAsync(reason)} />
            </Can>
          ) : null}
        </div>
      }
    >
      {m.acceptedReason ? <p className="mb-3 text-sm text-text-muted">{m.acceptedReason}</p> : null}
      <PlainTable<BillMatchView['lines'][number]>
        tableId="procurement.match"
        rows={m.lines}
        emptyTitle=""
        columns={[
          col('item', t('common:record.item'), (l) => l.item.name, { mobile: 'title' }),
          col('ordered', t('procurement:field.ordered'), (l) => formatQuantity(l.ordered), { kind: 'number' }),
          col('accepted', t('procurement:receipt.posted'), (l) => formatQuantity(l.accepted), { kind: 'number' }),
          col('billed', t('procurement:field.billed'), (l) => formatQuantity(l.billed), { kind: 'number' }),
          col('orderRate', t('procurement:match.orderRate'), (l) => formatMoney(l.orderRate), { kind: 'money' }),
          col('billRate', t('procurement:match.billRate'), (l) => formatMoney(l.billRate), { kind: 'money' }),
          col('issues', t('procurement:field.status'), (l) => (
            <span className="flex flex-wrap gap-1">
              {l.issues.length === 0 ? <StatusChip tone="success">{t('procurement:issue.none')}</StatusChip> : null}
              {l.issues.map((i) => (
                <StatusChip key={i} tone="warning">
                  {t(`procurement:issue.${i}`)}
                </StatusChip>
              ))}
            </span>
          )),
        ]}
      />
    </SectionCard>
  );
}

/** `/procurement/bills`: supplier bills against their order and the goods received. */
export function BillCheckPage() {
  const { t } = useProcurementTranslation();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show'] });
  const show = list.filters.show === 'all' ? 'all' : 'difference';
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, show };
  const query = useModuleQuery(['procurement', 'bills', params], (signal) => listBillMatches(params, signal));
  const page = query.data;
  return (
    <div className="flex flex-col gap-4">
      <TableToolbar
        search={{ value: list.searchInput, onChange: list.setSearchInput, placeholder: t('procurement:match.search') }}
        start={
          <SegmentedControl
            aria-label={t('procurement:receive.show')}
            options={(['difference', 'all'] as const).map((v) => ({ value: v, label: t(`procurement:match.${v}`) }))}
            value={show}
            onValueChange={(v) => list.setFilter('show', v === 'difference' ? null : v)}
          />
        }
      />
      {query.isError ? <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('procurement:tab.bills')} /> : null}
      {query.isLoading ? <Skeleton className="h-40 w-full" /> : null}
      {page?.data.length === 0 ? <EmptyState title={t('procurement:match.emptyTitle')} description={t('procurement:match.emptyBody')} /> : null}
      {page?.data.map((m) => (
        <MatchCard key={m.id} match={m} />
      ))}
      {page && page.totalPages > 1 ? <Pagination page={page.page} pageSize={page.pageSize} total={page.total} totalPages={page.totalPages} onPageChange={list.setPage} onPageSizeChange={list.setPageSize} /> : null}
    </div>
  );
}
