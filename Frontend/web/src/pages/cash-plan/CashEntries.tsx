import type { CashEntryView } from '@books/shared';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { reviewDocumentRoute } from '../../entities/review-item/index.js';
import { useCashPlanTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Pagination, PlainTable, SectionCard, SegmentedControl, StatusChip, col } from '../../shared/ui/index.js';

/** Where an entry comes from; an amount added by hand is on this page already. */
function sourceRoute(e: CashEntryView): string | null {
  if (e.kind === 'customer') return reviewDocumentRoute('sales_invoice', e.refId);
  if (e.kind === 'bill') return reviewDocumentRoute('purchase_bill', e.refId);
  if (e.kind === 'expense') return reviewDocumentRoute('expense', e.refId);
  if (e.kind === 'loan') return `/loans/list/${e.refId}`;
  return e.kind === 'recurring' ? '/expenses/recurring' : null;
}

/** Every amount in the plan, by day. The whole plan is loaded, so filtering and paging happen here. */
export function CashEntries({ entries }: { entries: readonly CashEntryView[] }) {
  const { t } = useCashPlanTranslation();
  const navigate = useNavigate();
  const [show, setShow] = useState<'all' | 'in' | 'out'>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const rows = entries.filter((e) => show === 'all' || e.direction === show);
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, totalPages);

  return (
    <SectionCard
      title={t('cashPlan:entries.title')}
      description={t('cashPlan:entries.description')}
      actions={
        <SegmentedControl
          aria-label={t('cashPlan:entries.label')}
          options={(['all', 'in', 'out'] as const).map((v) => ({
            value: v,
            label: t(`cashPlan:entries.${v}`),
          }))}
          value={show}
          onValueChange={(v) => {
            setShow(v as typeof show);
            setPage(1);
          }}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <PlainTable<CashEntryView>
          tableId="cash-plan.entries"
          rows={rows.slice((current - 1) * pageSize, current * pageSize)}
          getRowId={(r) => `${r.refId}-${r.date}-${r.amount}`}
          emptyTitle={t('cashPlan:entries.empty')}
          onRowClick={(r) => {
            const to = sourceRoute(r);
            if (to) navigate(to);
          }}
          columns={[
            col('date', t('cashPlan:entries.date'), (r) => formatDate(r.date), {
              kind: 'date',
            }),
            col('name', t('cashPlan:entries.name'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
            col('kind', t('cashPlan:entries.kind'), (r) => (r.number ? `${t(`cashPlan:kind.${r.kind}`)} · ${r.number}` : t(`cashPlan:kind.${r.kind}`)), { mobile: 'subtitle' }),
            col(
              'direction',
              t('cashPlan:items.direction'),
              (r) => (
                <div className="flex flex-wrap gap-1">
                  <StatusChip tone={r.direction === 'in' ? 'success' : 'neutral'}>{t(`cashPlan:entries.${r.direction}`)}</StatusChip>
                  {r.late ? <StatusChip tone="danger">{t('cashPlan:entries.late')}</StatusChip> : null}
                </div>
              ),
              { kind: 'status' },
            ),
            col('amount', t('cashPlan:entries.amount'), (r) => formatMoney(r.amount), { kind: 'money' }),
          ]}
        />
        {rows.length > 0 ? (
          <Pagination
            page={current}
            pageSize={pageSize}
            total={rows.length}
            totalPages={totalPages}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        ) : null}
      </div>
    </SectionCard>
  );
}
