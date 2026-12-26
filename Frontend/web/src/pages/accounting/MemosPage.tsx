import type { MemoStatus, MemoSummary } from '@books/shared';
import { useNavigate } from 'react-router-dom';

import { VoucherTypeBadge } from '../../entities/voucher/index.js';
import { listMemos } from '../../shared/api/memos.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useAccountingTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Button, Can, StatusChip, RecordTable } from '../../shared/ui/index.js';

export const MEMO_TONE = { open: 'warning', in_books: 'success', cancelled: 'neutral' } as const satisfies Record<MemoStatus, string>;

/** `/accounting/memos` (T-6504): entries noted down and not in the books yet. */
export function MemosPage() {
  const { t } = useAccountingTranslation();
  const navigate = useNavigate();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['status'] });
  const status = list.filters.status ?? 'open';
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, status: status === 'all' ? undefined : status };
  const query = useModuleQuery(['accounting', 'memos', params], (signal) => listMemos(params, signal));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-prose text-sm text-text-muted">{t('accounting:memo.about')}</p>
        <Can permission="accounting.create">
          <Button type="button" onClick={() => navigate('/accounting/memos/new')}>
            {t('accounting:memo.new')}
          </Button>
        </Can>
      </div>
      <RecordTable<MemoSummary>
        tableId="accounting.memos"
        query={query}
        list={list}
        what={t('accounting:memo.what')}
        searchPlaceholder={t('accounting:memo.search')}
        filterFields={[
          { type: 'select', name: 'status', label: t('accounting:memo.field.status'), placeholder: t('accounting:memo.status.open'), options: (['in_books', 'cancelled', 'all'] as const).map((v) => ({ value: v, label: t(`accounting:memo.status.${v}`) })) },
        ]}
        emptyTitle={t('accounting:memo.emptyTitle')}
        emptyBody={t('accounting:memo.emptyBody')}
        onRowClick={(r) => navigate(`/accounting/memos/${r.id}`)}
        columns={[
          { id: 'code', header: t('accounting:memo.field.code'), accessorFn: (r) => r.code },
          { id: 'date', header: t('accounting:memo.field.date'), accessorFn: (r) => r.date, cell: ({ row }) => formatDate(row.original.date) },
          { id: 'type', header: t('accounting:memo.field.type'), accessorFn: (r) => r.type, cell: ({ row }) => <VoucherTypeBadge type={row.original.type} /> },
          { id: 'narration', header: t('accounting:memo.field.narration'), accessorFn: (r) => r.narration ?? '—' },
          { id: 'remindOn', header: t('accounting:memo.field.remindOn'), accessorFn: (r) => r.remindOn ?? '', cell: ({ row }) => (row.original.remindOn ? formatDate(row.original.remindOn) : '—') },
          { id: 'amount', header: t('accounting:memo.field.amount'), accessorFn: (r) => r.amount, cell: ({ row }) => formatMoney(row.original.amount), meta: { align: 'right' } },
          { id: 'status', header: t('accounting:memo.field.status'), accessorFn: (r) => r.status, cell: ({ row }) => <StatusChip tone={MEMO_TONE[row.original.status]}>{t(`accounting:memo.status.${row.original.status}`)}</StatusChip> },
        ]}
      />
    </div>
  );
}
