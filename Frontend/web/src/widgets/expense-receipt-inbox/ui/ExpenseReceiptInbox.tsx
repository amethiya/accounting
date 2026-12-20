import type { ExpenseReceiptView } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { FileImage, FileText } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { RECEIPT_LOW_CONFIDENCE_SHOWN, ReceiptStatusChip, ReceiptThumb, newExpenseFromReceiptPath, receiptFailureText, useReceiptList } from '../../../entities/expense-receipt/index.js';
import { MemberAvatar } from '../../../entities/member/index.js';
import { RemoveReceiptButton } from '../../../features/remove-expense-receipt/index.js';
import { RetryReceiptButton } from '../../../features/retry-expense-receipt/index.js';
import { ReceiptDropZone } from '../../../features/upload-expense-receipt/index.js';
import { useListQueryParams } from '../../../shared/hooks/useListQueryParams.js';
import { useExpensesTranslation } from '../../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import { Button, Can, DataTable, EmptyState, FadeIn, FilterBar, Input, Pagination, ReportErrorState, SegmentedControl, Select, Skeleton, rowChangedClass } from '../../../shared/ui/index.js';
import type { FilterChip } from '../../../shared/ui/index.js';

const LINKED_VALUES = ['unlinked', 'used', 'all'] as const;
const STATUS_VALUES = ['queued', 'processing', 'extracted', 'failed'] as const;
const ALL = '__all__';
const FILTER_KEYS = ['linked', 'receiptStatus', 'dateFrom', 'dateTo', 'focus', 'uploadedBy'] as const;
const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VIEW_KEY = 'books.expenses.receipts.view';
type InboxView = 'grid' | 'list';

/** The remembered grid/list choice (per browser). Storage can be blocked or empty: the grid is the default (T-4009 D3). */
function readView(): InboxView {
  try {
    return window.localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

function writeView(view: InboxView): void {
  try {
    window.localStorage.setItem(VIEW_KEY, view);
  } catch {
    // The choice just is not remembered.
  }
}

/**
 * The Receipts tab (T-1512 D6): receipts not used yet by default, with filters for used / all, status and date range, the
 * read vendor and total (muted when the reader was unsure), and the actions Create expense, Retry and Remove. A used receipt
 * links to its expense. Server paging; the URL holds the view.
 */
export function ExpenseReceiptInbox() {
  const { t } = useExpensesTranslation();
  const params = useListQueryParams({ allowedSortKeys: [], filterKeys: FILTER_KEYS, defaultPageSize: 25 });
  const linkedRaw = params.filters['linked'];
  const linked = (LINKED_VALUES as readonly string[]).includes(linkedRaw ?? '') ? (linkedRaw as (typeof LINKED_VALUES)[number]) : 'unlinked';
  const statusRaw = params.filters['receiptStatus'];
  const status = (STATUS_VALUES as readonly string[]).includes(statusRaw ?? '') ? (statusRaw as (typeof STATUS_VALUES)[number]) : undefined;
  const from = ISO_DATE.test(params.filters['dateFrom'] ?? '') ? params.filters['dateFrom'] : undefined;
  const to = ISO_DATE.test(params.filters['dateTo'] ?? '') ? params.filters['dateTo'] : undefined;
  const focusRaw = params.filters['focus'];
  const focus = focusRaw && UUID.test(focusRaw) ? focusRaw : null;

  const userId = useSessionStore((st) => st.user?.id ?? null);
  const uploadedByRaw = params.filters['uploadedBy'];
  const uploadedBy = uploadedByRaw === 'me' || (uploadedByRaw && UUID.test(uploadedByRaw)) ? uploadedByRaw : undefined;

  const [view, setViewState] = useState<InboxView>(readView);
  const setView = (next: InboxView) => {
    setViewState(next);
    writeView(next);
  };

  const query = useReceiptList({
    page: params.page,
    pageSize: params.pageSize,
    ...(linked === 'unlinked' ? { linked: false } : linked === 'used' ? { linked: true } : {}),
    ...(status ? { status } : {}),
    ...(uploadedBy ? { uploadedBy } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  });
  const rows = query.data?.data ?? [];
  const uploaders = query.data?.uploaders ?? [];
  const hasFilters = linked !== 'unlinked' || Boolean(status || from || to || uploadedBy);

  const columns = useMemo<ColumnDef<ExpenseReceiptView, unknown>[]>(() => {
    const list: ColumnDef<ExpenseReceiptView, unknown>[] = [
      {
        id: 'file',
        header: t('expenses:receipts.inbox.col.file'),
        accessorFn: (row) => row.fileName,
        cell: ({ row }) => {
          const Icon = row.original.contentType === 'application/pdf' ? FileText : FileImage;
          return (
            <span className="flex min-w-0 items-center gap-2">
              <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-text-muted" />
              <span className="truncate" title={row.original.fileName}>
                {row.original.fileName}
              </span>
            </span>
          );
        },
        enableSorting: false,
        meta: { kind: 'text', label: t('expenses:receipts.inbox.col.file'), mobile: 'title' },
      },
      {
        id: 'uploadedAt',
        header: t('expenses:receipts.inbox.col.uploadedAt'),
        accessorFn: (row) => row.createdAt,
        cell: ({ row }) => <span className="tabular-nums">{formatDateTime(row.original.createdAt)}</span>,
        enableSorting: false,
        meta: { kind: 'date', label: t('expenses:receipts.inbox.col.uploadedAt'), mobile: 'subtitle' },
      },
      {
        id: 'uploadedBy',
        header: t('expenses:receipts.inbox.col.uploadedBy'),
        accessorFn: (row) => row.uploadedBy.name,
        cell: ({ row }) => (
          <span className="flex min-w-0 items-center gap-2">
            <MemberAvatar name={row.original.uploadedBy.name} className="h-7 w-7" />
            <span className="truncate">{row.original.uploadedBy.id === userId ? t('expenses:receipts.inbox.you') : row.original.uploadedBy.name}</span>
          </span>
        ),
        enableSorting: false,
        meta: { kind: 'text', label: t('expenses:receipts.inbox.col.uploadedBy'), mobile: 'detail' },
      },
      {
        id: 'status',
        header: t('expenses:receipts.inbox.col.status'),
        accessorFn: (row) => row.status,
        cell: ({ row }) => (
          <span className="flex flex-col items-start gap-0.5">
            <ReceiptStatusChip status={row.original.status} used={row.original.expense !== null} />
            {row.original.status === 'failed' ? <span className="text-xs text-text-muted">{receiptFailureText(t, row.original.errorCode)}</span> : null}
          </span>
        ),
        enableSorting: false,
        meta: { kind: 'status', label: t('expenses:receipts.inbox.col.status'), mobile: 'detail' },
      },
      {
        id: 'vendor',
        header: t('expenses:receipts.inbox.col.vendor'),
        accessorFn: (row) => row.extraction?.vendorName ?? '',
        cell: ({ row }) => {
          const x = row.original.extraction;
          if (!x?.vendorName) return <span className="text-text-muted">—</span>;
          const unsure = x.fieldConfidence.vendor !== null && x.fieldConfidence.vendor < RECEIPT_LOW_CONFIDENCE_SHOWN;
          return <span className={unsure ? 'text-text-muted' : ''}>{x.vendorName}</span>;
        },
        enableSorting: false,
        meta: { kind: 'text', label: t('expenses:receipts.inbox.col.vendor'), mobile: 'detail' },
      },
      {
        id: 'total',
        header: t('expenses:receipts.inbox.col.total'),
        accessorFn: (row) => row.extraction?.total ?? '',
        cell: ({ row }) => {
          const x = row.original.extraction;
          if (!x?.total) return <span className="text-text-muted">—</span>;
          const unsure = x.fieldConfidence.total !== null && x.fieldConfidence.total < RECEIPT_LOW_CONFIDENCE_SHOWN;
          return <span className={`tabular-nums ${unsure ? 'text-text-muted' : 'font-medium'}`}>{formatMoney(x.total)}</span>;
        },
        enableSorting: false,
        meta: { kind: 'money', label: t('expenses:receipts.inbox.col.total'), align: 'right', mobile: 'detail' },
      },
      {
        id: 'expense',
        header: t('expenses:receipts.inbox.col.expense'),
        accessorFn: (row) => row.expense?.number ?? '',
        cell: ({ row }) =>
          row.original.expense ? (
            <Link to={`/expenses/${row.original.expense.id}`} className={LINK_CLASS} onClick={(e) => e.stopPropagation()}>
              {row.original.expense.number ?? t('expenses:list.draft')}
            </Link>
          ) : (
            <span className="text-text-muted">{t('expenses:receipts.inbox.notUsed')}</span>
          ),
        enableSorting: false,
        meta: { kind: 'text', label: t('expenses:receipts.inbox.col.expense'), mobile: 'detail' },
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">{t('expenses:receipts.inbox.col.actions')}</span>,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <span className="flex flex-wrap items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
              {r.expense === null && r.status !== 'queued' && r.status !== 'processing' ? (
                <Can permission="expenses.create">
                  <Button asChild size="sm" variant="outline">
                    <Link to={newExpenseFromReceiptPath(r.id)}>{t('expenses:receipts.inbox.create')}</Link>
                  </Button>
                </Can>
              ) : null}
              {r.status === 'failed' ? <RetryReceiptButton receiptId={r.id} /> : null}
              {r.expense === null || r.expense.status === 'draft' ? (
                <RemoveReceiptButton receiptId={r.id} fileName={r.fileName} uploadedById={r.uploadedBy.id} variant="icon" onRemoved={() => undefined} />
              ) : null}
            </span>
          );
        },
        enableSorting: false,
        meta: { kind: 'text', label: t('expenses:receipts.inbox.col.actions'), hideable: false, align: 'right', mobile: 'detail' },
      },
    ];
    return list;
  }, [t, userId]);

  const linkedOptions = [
    { value: 'unlinked', label: t('expenses:receipts.inbox.filter.unlinked') },
    { value: 'used', label: t('expenses:receipts.inbox.filter.used') },
    { value: 'all', label: t('expenses:receipts.inbox.filter.all') },
  ];
  // Anyone (default), Me, then everyone who uploaded under the other filters with their counts (T-4211 D1). A chosen uploader
  // who is not in the list (no receipts under the other filters) stays selectable so the select never shows a blank value.
  const uploaderOptions = [
    { value: ALL, label: t('expenses:receipts.inbox.filter.anyone') },
    { value: 'me', label: t('expenses:receipts.inbox.filter.me') },
    ...uploaders.filter((u) => u.id !== userId).map((u) => ({ value: u.id, label: t('expenses:receipts.inbox.filter.uploaderOption', { name: u.name, count: u.count }) })),
    ...(uploadedBy && uploadedBy !== 'me' && uploadedBy !== userId && !uploaders.some((u) => u.id === uploadedBy) ? [{ value: uploadedBy, label: t('expenses:receipts.inbox.col.uploadedBy') }] : []),
  ];
  const statusOptions = [{ value: ALL, label: t('expenses:receipts.inbox.filter.allStatuses') }, ...STATUS_VALUES.map((s) => ({ value: s, label: t(`expenses:receipts.status.${s}`) }))];

  const chips: FilterChip[] = [];
  if (linked !== 'unlinked') chips.push({ key: 'linked', label: linkedOptions.find((o) => o.value === linked)?.label ?? '', onRemove: () => params.setFilter('linked', null) });
  if (status) chips.push({ key: 'status', label: `${t('expenses:receipts.inbox.filter.status')}: ${t(`expenses:receipts.status.${status}`)}`, onRemove: () => params.setFilter('receiptStatus', null) });
  if (from) chips.push({ key: 'from', label: `${t('expenses:receipts.inbox.filter.from')}: ${formatDate(from)}`, onRemove: () => params.setFilter('dateFrom', null) });
  if (to) chips.push({ key: 'to', label: `${t('expenses:receipts.inbox.filter.to')}: ${formatDate(to)}`, onRemove: () => params.setFilter('dateTo', null) });
  if (uploadedBy) {
    const who = uploadedBy === 'me' ? t('expenses:receipts.inbox.filter.me') : (uploaders.find((u) => u.id === uploadedBy)?.name ?? t('expenses:receipts.inbox.col.uploadedBy'));
    chips.push({ key: 'uploadedBy', label: t('expenses:receipts.inbox.filter.uploaderChip', { name: who }), onRemove: () => params.setFilter('uploadedBy', null) });
  }

  const emptyState = (
    <EmptyState
      variant={hasFilters ? 'search' : 'page'}
      title={hasFilters ? t('expenses:receipts.inbox.empty.noMatch') : t('expenses:receipts.inbox.empty.title')}
      description={hasFilters ? t('expenses:receipts.inbox.empty.noMatchBody') : t('expenses:receipts.inbox.empty.body')}
      action={
        hasFilters ? (
          <Button type="button" variant="secondary" onClick={params.clearFilters}>
            {t('common:actions.clearFilters')}
          </Button>
        ) : undefined
      }
    />
  );

  return (
    <div className="flex flex-col gap-4">
      <ReceiptDropZone onUploaded={() => undefined} />

      <FilterBar
        chips={chips}
        onClearAll={params.clearFilters}
        resultCount={query.data ? t('expenses:receipts.inbox.resultCount', { count: query.data.total }) : undefined}
        actions={
          <SegmentedControl
            aria-label={t('expenses:receipts.inbox.view.label')}
            value={view}
            onValueChange={(v) => setView(v === 'list' ? 'list' : 'grid')}
            options={[
              { value: 'grid', label: t('expenses:receipts.inbox.view.grid') },
              { value: 'list', label: t('expenses:receipts.inbox.view.list') },
            ]}
          />
        }
      >
        <Select aria-label={t('expenses:receipts.inbox.filter.used_label')} options={linkedOptions} value={linked} onValueChange={(v) => params.setFilter('linked', v === 'unlinked' ? null : v)} className="w-full md:w-44" />
        <Select
          aria-label={t('expenses:receipts.inbox.filter.uploadedBy')}
          options={uploaderOptions}
          value={uploadedBy ?? ALL}
          onValueChange={(v) => params.setFilter('uploadedBy', v === ALL ? null : v)}
          className="w-full md:w-52"
        />
        <Select aria-label={t('expenses:receipts.inbox.filter.status')} options={statusOptions} value={status ?? ALL} onValueChange={(v) => params.setFilter('receiptStatus', v === ALL ? null : v)} className="w-full md:w-40" />
        <div className="flex items-center gap-2">
          <Input type="date" aria-label={t('expenses:receipts.inbox.filter.from')} value={from ?? ''} onChange={(e) => params.setFilter('dateFrom', e.target.value || null)} className="w-full md:w-40" />
          <span aria-hidden="true" className="text-text-muted">
            –
          </span>
          <Input type="date" aria-label={t('expenses:receipts.inbox.filter.to')} value={to ?? ''} onChange={(e) => params.setFilter('dateTo', e.target.value || null)} className="w-full md:w-40" />
        </div>
      </FilterBar>

      {query.error ? (
        <ReportErrorState error={query.error} onRetry={() => void query.refetch()} what={t('expenses:receipts.inbox.what')} />
      ) : (
        <FadeIn className="flex flex-col gap-3">
          {view === 'list' ? (
            <DataTable
              columns={columns}
              data={rows}
              loading={query.isLoading}
              sort={null}
              onSortChange={() => undefined}
              getRowId={(row) => row.id}
              tableId="expenses.receipts"
              columnChooser
              rowClassName={(row) => (row.id === focus ? rowChangedClass : undefined)}
              emptyState={emptyState}
            />
          ) : query.isLoading ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" aria-busy="true">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-64 w-full rounded-lg" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <div className="rounded-lg border border-border bg-surface shadow-card">{emptyState}</div>
          ) : (
            <ul className="grid list-none gap-4 p-0 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" data-testid="receipt-grid">
              {rows.map((r) => (
                <li key={r.id}>
                  <ReceiptCard receipt={r} focused={r.id === focus} />
                </li>
              ))}
            </ul>
          )}
          {query.data ? (
            <Pagination page={query.data.page} pageSize={query.data.pageSize} total={query.data.total} totalPages={query.data.totalPages} onPageChange={params.setPage} onPageSizeChange={params.setPageSize} />
          ) : null}
        </FadeIn>
      )}
    </div>
  );
}

/**
 * One receipt as a card of the tray (T-4009 D3): thumbnail (or file-type icon), file name, who uploaded it and when, the
 * extraction status chip (reading info, ready success, failed danger with the reason and Retry, used neutral), the read
 * vendor, amount and date (muted when the reader was unsure), and the primary action "Create expense".
 */
function ReceiptCard({ receipt: r, focused }: { receipt: ExpenseReceiptView; focused: boolean }) {
  const { t } = useExpensesTranslation();
  const userId = useSessionStore((st) => st.user?.id ?? null);
  const x = r.extraction;
  const used = r.expense !== null;
  const reading = r.status === 'queued' || r.status === 'processing';
  const unsure = (field: 'vendor' | 'total' | 'date') => x !== null && x.fieldConfidence[field] !== null && (x.fieldConfidence[field] as number) < RECEIPT_LOW_CONFIDENCE_SHOWN;
  const FileIcon = r.contentType === 'application/pdf' ? FileText : FileImage;
  return (
    <article
      className={`flex h-full flex-col overflow-hidden rounded-lg border bg-surface shadow-card ${focused ? 'border-primary' : 'border-border'}`}
      aria-label={r.fileName}
      data-testid="receipt-card"
      data-status={r.status}
    >
      <div className="h-36 w-full overflow-hidden border-b border-border bg-surface-muted">
        <ReceiptThumb id={r.id} fileName={r.fileName} contentType={r.contentType} />
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <ReceiptStatusChip status={r.status} used={used} />
          <FileIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-text-subtle" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-text" title={r.fileName}>
            {r.fileName}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-text-muted">
            <MemberAvatar name={r.uploadedBy.name} className="h-5 w-5 text-[10px]" />
            <span className="truncate">{t('expenses:receipts.inbox.card.uploaded', { name: r.uploadedBy.id === userId ? t('expenses:receipts.inbox.you') : r.uploadedBy.name, time: formatDateTime(r.createdAt) })}</span>
          </p>
        </div>
        {r.status === 'failed' ? (
          <p className="text-xs text-danger" role="alert">
            {receiptFailureText(t, r.errorCode)}
          </p>
        ) : reading ? (
          <p className="text-xs text-text-muted" role="status">
            {t('expenses:receipts.reading')}
          </p>
        ) : x ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-text-muted">{t('expenses:receipts.inbox.col.vendor')}</dt>
            <dd className={`truncate text-right ${unsure('vendor') ? 'text-text-muted' : 'text-text'}`}>{x.vendorName ?? '—'}</dd>
            <dt className="text-text-muted">{t('expenses:receipts.inbox.col.total')}</dt>
            <dd className={`text-right tabular-nums ${unsure('total') ? 'text-text-muted' : 'font-medium text-text'}`}>{x.total ? formatMoney(x.total) : '—'}</dd>
            <dt className="text-text-muted">{t('expenses:receipts.inbox.card.date')}</dt>
            <dd className={`text-right tabular-nums ${unsure('date') ? 'text-text-muted' : 'text-text'}`}>{x.date ? formatDate(x.date) : '—'}</dd>
          </dl>
        ) : null}
        {used ? (
          <p className="text-xs text-text-muted">
            {t('expenses:receipts.inbox.card.usedIn')}{' '}
            <Link to={`/expenses/${r.expense?.id ?? ''}`} className={LINK_CLASS}>
              {r.expense?.number ?? t('expenses:list.draft')}
            </Link>
          </p>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="flex items-center gap-1">
            {r.status === 'failed' ? <RetryReceiptButton receiptId={r.id} /> : null}
            {r.expense === null || r.expense.status === 'draft' ? <RemoveReceiptButton receiptId={r.id} fileName={r.fileName} uploadedById={r.uploadedBy.id} variant="icon" onRemoved={() => undefined} /> : null}
          </span>
          {r.expense === null && !reading ? (
            <Can permission="expenses.create">
              <Button asChild size="sm">
                <Link to={newExpenseFromReceiptPath(r.id)}>{t('expenses:receipts.inbox.create')}</Link>
              </Button>
            </Can>
          ) : null}
        </div>
      </div>
    </article>
  );
}
