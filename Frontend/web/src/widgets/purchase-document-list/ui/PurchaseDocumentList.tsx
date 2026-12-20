import type { PurchaseDocumentSummary } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { Paperclip } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { SettlementCell, useSettlements } from '../../../entities/banking-document/index.js';
import {
  DocumentNumber,
  PURCHASE_DERIVED_FILTERS,
  PURCHASE_DEBIT_KIND_FILTERS,
  PURCHASE_DEBIT_STATUS_FILTERS,
  PURCHASE_FILTER_KEYS,
  PURCHASE_ORDER_STATUS_FILTERS,
  PURCHASE_REVIEW_FILTERS,
  PURCHASE_SORT_KEYS,
  PURCHASE_STATUS_FILTERS,
  PurchaseDerivedChip,
  PurchaseStatusChip,
  PurchaseSupplierCombobox,
  parsePurchaseDate,
  parsePurchaseDebitKind,
  parsePurchaseDerived,
  parsePurchaseId,
  parsePurchaseReviewState,
  parsePurchaseStatus,
  ATTACHMENTS_ANCHOR,
  purchaseDocumentPath,
  usePurchaseDocumentList,
} from '../../../entities/purchase-document/index.js';
import type { PurchaseSortKey, PurchaseSupplierOption } from '../../../entities/purchase-document/index.js';
import { BillFromOrdersAction } from '../../../features/convert-purchase-order/index.js';
import { PrintPurchaseDocument } from '../../../features/print-purchase-document/index.js';
import type { PurchaseSegmentType } from '../../../shared/api/purchase.js';
import { useListQueryParams } from '../../../shared/hooks/useListQueryParams.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { enumLabel, useBankingTranslation, usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../../shared/lib/dates.js';
import { formatMoney, sumMoney } from '../../../shared/lib/money.js';
import {
  Button,
  DataTable,
  EmptyState,
  FadeIn,
  FilterBar,
  Input,
  Pagination,
  ReportErrorState,
  Select,
  StatusChip,
  rowChangedClass,
  rowSettledClass,
} from '../../../shared/ui/index.js';
import type { FilterChip } from '../../../shared/ui/index.js';

const ALL = 'all';
/** An order has no supplier bill or due date; a bill has no billing state (T-1413 D2). */
const ORDER_ONLY = new Set(['billing', 'expectedDate']);
const BILL_ONLY = new Set(['supplierBillNumber', 'supplierBillDate', 'dueDate', 'payment']);
/** Bills do not print (Q-PUR-25 A). */
const PRINTABLE_ONLY = new Set(['print']);

export interface PurchaseDocumentListProps {
  /** The document type listed: bills, orders or debit notes (T-1414). */
  type?: PurchaseSegmentType | undefined;
}

/**
 * The purchase document list (T-1411 D3): number (or "Draft" / "Numbered on approval"), date, supplier, supplier bill
 * number and date, grand total (right-aligned), due date with an "Overdue" chip when a posted bill is past due, the
 * attachment paper-clip count, status chip and who created it. Filters (status, review state, supplier, date range,
 * search, overdue), sort and paging all live in the URL; a document saved a moment ago flashes once when the user
 * comes back to the list.
 */
export function PurchaseDocumentList({ type = 'purchase_bill' }: PurchaseDocumentListProps) {
  const { t } = usePurchaseTranslation();
  const order = type === 'purchase_order';
  const debit = type === 'debit_note';
  const navigate = useNavigate();
  const location = useLocation();
  const params = useListQueryParams({
    allowedSortKeys: PURCHASE_SORT_KEYS,
    filterKeys: PURCHASE_FILTER_KEYS,
  });

  const status = parsePurchaseStatus(params.filters['status']);
  const reviewState = parsePurchaseReviewState(params.filters['reviewState']);
  const supplierId = parsePurchaseId(params.filters['supplierId']);
  const dateFrom = parsePurchaseDate(params.filters['dateFrom']);
  const dateTo = parsePurchaseDate(params.filters['dateTo']);
  const overdue = !order && params.filters['overdue'] === 'true';
  const kind = debit ? parsePurchaseDebitKind(params.filters['kind']) : undefined;
  const derived = order ? parsePurchaseDerived(params.filters['derivedStatus']) : undefined;
  // The picked supplier's label is held here; after a reload the URL still filters but the label reads generically.
  const [picked, setPicked] = useState<PurchaseSupplierOption | null>(null);
  const supplierValue: PurchaseSupplierOption | null = supplierId
    ? picked?.id === supplierId
      ? picked
      : {
          id: supplierId,
          name: t('purchase:list.filter.supplierActive'),
          gstin: null,
          stateCode: '',
          creditDays: null,
        }
    : null;

  const query = usePurchaseDocumentList(type, {
    page: params.page,
    pageSize: params.pageSize,
    ...(status ? { status } : {}),
    ...(reviewState ? { reviewState } : {}),
    ...(supplierId ? { supplierId } : {}),
    ...(dateFrom ? { from: dateFrom } : {}),
    ...(dateTo ? { to: dateTo } : {}),
    ...(overdue ? { overdue: true } : {}),
    ...(derived ? { derivedStatus: derived } : {}),
    ...(kind ? { kind } : {}),
    ...(params.search ? { search: params.search } : {}),
    ...(params.sort ? { sort: params.sort.key as PurchaseSortKey, order: params.sort.dir } : {}),
  });

  const changedId = (location.state as { changedId?: string } | null)?.changedId ?? null;
  const [flash, setFlash] = useState<'changed' | 'settled' | null>(changedId ? 'changed' : null);
  useEffect(() => {
    if (!changedId) return;
    setFlash('changed');
    const frame = requestAnimationFrame(() => setFlash('settled'));
    return () => cancelAnimationFrame(frame);
  }, [changedId]);

  // The Payment column (T-1612 D2): one settlements call for the posted bills on this page; a failed call leaves it blank.
  const { t: tBanking } = useBankingTranslation();
  const canSeePayments = usePermission('purchase.view');
  const pageRows = query.data?.data;
  const billList = type === 'purchase_bill';
  const postedIds = useMemo(() => (billList ? (pageRows ?? []).filter((r) => r.status === 'posted').map((r) => r.id).slice(0, 100) : []), [billList, pageRows]);
  const settlements = useSettlements('purchase_bill', postedIds, billList && canSeePayments).data;

  const today = todayIso();
  const columns = useMemo<ColumnDef<PurchaseDocumentSummary, unknown>[]>(
    () => [
      {
        id: 'number',
        header: t('purchase:list.col.number'),
        accessorFn: (row) => row.number ?? '',
        cell: ({ row }) => <DocumentNumber number={row.original.number} underReview={row.original.review?.state === 'submitted' || row.original.review?.state === 'returned'} />,
        meta: { sortKey: 'number', kind: 'text', label: t('purchase:list.col.number'), mobile: 'title' },
      },
      {
        id: 'date',
        header: t('purchase:list.col.date'),
        accessorFn: (row) => row.date,
        cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.date)}</span>,
        meta: { sortKey: 'date', kind: 'date', label: t('purchase:list.col.date'), mobile: 'subtitle' },
      },
      {
        id: 'supplier',
        header: t('purchase:list.col.supplier'),
        accessorFn: (row) => row.supplier.name,
        meta: { kind: 'text', label: t('purchase:list.col.supplier'), mobile: 'detail' },
      },
      {
        id: 'supplierBillNumber',
        header: t('purchase:list.col.supplierBillNumber'),
        accessorFn: (row) => row.supplierBillNumber ?? '',
        cell: ({ row }) => <span className="tabular-nums">{row.original.supplierBillNumber ?? '—'}</span>,
        meta: { kind: 'text', label: t('purchase:list.col.supplierBillNumber'), mobile: 'detail' },
      },
      {
        id: 'supplierBillDate',
        header: t('purchase:list.col.supplierBillDate'),
        accessorFn: (row) => row.supplierBillDate ?? '',
        cell: ({ row }) => (row.original.supplierBillDate ? <span className="tabular-nums">{formatDate(row.original.supplierBillDate)}</span> : '—'),
        meta: { sortKey: 'supplierBillDate', kind: 'date', label: t('purchase:list.col.supplierBillDate'), mobile: 'hidden' },
      },
      {
        id: 'grandTotal',
        header: t('purchase:list.col.grandTotal'),
        accessorFn: (row) => row.grandTotal,
        cell: ({ row }) => <span className="font-medium tabular-nums">{formatMoney(row.original.grandTotal)}</span>,
        meta: { sortKey: 'grandTotal', kind: 'money', label: t('purchase:list.col.grandTotal'), mobile: 'detail' },
      },
      {
        id: 'dueDate',
        header: t('purchase:list.col.dueDate'),
        accessorFn: (row) => row.dueDate ?? '',
        cell: ({ row }) => {
          const due = row.original.dueDate;
          if (!due) return '—';
          const late = row.original.status === 'posted' && due < today;
          return (
            <span className="inline-flex items-center gap-2">
              <span className="tabular-nums">{formatDate(due)}</span>
              {late ? <StatusChip tone="danger">{t('purchase:list.overdue')}</StatusChip> : null}
            </span>
          );
        },
        meta: { sortKey: 'dueDate', kind: 'date', label: t('purchase:list.col.dueDate'), mobile: 'detail' },
      },
      {
        id: 'expectedDate',
        header: t('purchase:order.list.col.expectedDate'),
        accessorFn: (row) => row.expectedDate ?? '',
        cell: ({ row }) => (row.original.expectedDate ? <span className="tabular-nums">{formatDate(row.original.expectedDate)}</span> : '—'),
        meta: { sortKey: 'expectedDate', kind: 'date', label: t('purchase:order.list.col.expectedDate'), mobile: 'detail' },
      },
      {
        id: 'attachments',
        header: t('purchase:list.col.attachments'),
        accessorFn: (row) => row.attachmentCount,
        cell: ({ row }) =>
          row.original.attachmentCount > 0 ? (
            <Link
              to={`${purchaseDocumentPath(type, row.original.id)}#${ATTACHMENTS_ANCHOR}`}
              onClick={(event) => event.stopPropagation()}
              className="inline-flex items-center gap-1 text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={t('purchase:list.attachmentCount', {
                count: row.original.attachmentCount,
              })}
            >
              <Paperclip aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="tabular-nums">{row.original.attachmentCount}</span>
            </Link>
          ) : (
            ''
          ),
        enableSorting: false,
        meta: { kind: 'text', label: t('purchase:list.col.attachments'), mobile: 'hidden' },
      },
      {
        id: 'status',
        header: t('purchase:list.col.status'),
        accessorFn: (row) => row.status,
        cell: ({ row }) => <PurchaseStatusChip status={row.original.status} review={row.original.review} />,
        meta: { kind: 'status', label: t('purchase:list.col.status'), mobile: 'detail' },
      },
      {
        id: 'billing',
        header: t('purchase:order.list.col.billing'),
        accessorFn: (row) => row.derivedStatus ?? '',
        // Only an issued order has a billing state; a draft or cancelled one has none.
        cell: ({ row }) => (row.original.status === 'issued' ? <PurchaseDerivedChip value={row.original.derivedStatus} /> : ''),
        enableSorting: false,
        meta: { kind: 'status', label: t('purchase:order.list.col.billing'), mobile: 'detail' },
      },
      {
        id: 'payment',
        header: tBanking('banking:payments.col.payment'),
        enableSorting: false,
        cell: ({ row }) => (row.original.status === 'posted' ? <SettlementCell view={settlements?.get(row.original.id)} /> : null),
        meta: { kind: 'text', label: tBanking('banking:payments.col.payment'), mobile: 'detail' },
      },
      {
        id: 'createdBy',
        header: t('purchase:list.col.createdBy'),
        accessorFn: (row) => row.createdBy.name,
        meta: { kind: 'text', label: t('purchase:list.col.createdBy'), mobile: 'hidden' },
      },
      {
        id: 'print',
        header: t('purchase:print.menu'),
        enableSorting: false,
        cell: ({ row }) => (type === 'purchase_bill' ? null : <PrintPurchaseDocument type={type} doc={row.original} variant="icon" />),
        meta: { align: 'right', kind: 'text', label: t('purchase:print.menu'), hideable: false, mobile: 'hidden' },
      },
    ],
    [t, tBanking, today, type, settlements],
  );
  const visibleColumns = useMemo(() => columns.filter((c) => (c.id === 'payment' && !canSeePayments ? false : !order && !debit && PRINTABLE_ONLY.has(c.id ?? '') ? false : order ? !BILL_ONLY.has(c.id ?? '') : debit ? !BILL_ONLY.has(c.id ?? '') && !ORDER_ONLY.has(c.id ?? '') : !ORDER_ONLY.has(c.id ?? ''))), [columns, order, debit, canSeePayments]);

  const statusOptions = [
    { value: ALL, label: t('purchase:list.filter.allStatuses') },
    ...(order ? PURCHASE_ORDER_STATUS_FILTERS : debit ? PURCHASE_DEBIT_STATUS_FILTERS : PURCHASE_STATUS_FILTERS).map((v) => ({
      value: v,
      label: enumLabel(t, 'purchaseDocStatus', v),
    })),
  ];
  const derivedOptions = [
    { value: ALL, label: t('purchase:order.list.filter.allBilling') },
    ...PURCHASE_DERIVED_FILTERS.map((v) => ({
      value: v,
      label: enumLabel(t, 'purchaseDerivedStatus', v),
    })),
  ];
  const kindOptions = [
    { value: ALL, label: t('purchase:debitNote.list.filter.allKinds') },
    ...PURCHASE_DEBIT_KIND_FILTERS.map((v) => ({ value: v, label: enumLabel(t, 'debitNoteKind', v) })),
  ];
  const reviewOptions = [
    { value: ALL, label: t('purchase:list.filter.allReview') },
    ...PURCHASE_REVIEW_FILTERS.map((v) => ({
      value: v,
      label: enumLabel(t, 'reviewState', v),
    })),
  ];
  const hasFilters = Boolean(status || reviewState || supplierId || dateFrom || dateTo || overdue || derived || kind || params.search);
  const rows = query.data?.data ?? [];
  const copy = {
    search: order ? t('purchase:order.list.searchPlaceholder') : debit ? t('purchase:debitNote.list.searchPlaceholder') : t('purchase:list.searchPlaceholder'),
    what: order ? t('purchase:order.list.what') : debit ? t('purchase:debitNote.list.what') : t('purchase:list.what'),
    emptyTitle: order ? t('purchase:order.list.empty.title') : debit ? t('purchase:debitNote.list.empty.title') : t('purchase:list.empty.title'),
    emptyBody: order ? t('purchase:order.list.empty.body') : debit ? t('purchase:debitNote.list.empty.body') : t('purchase:list.empty.body'),
    noMatch: order ? t('purchase:order.list.empty.noMatch') : debit ? t('purchase:debitNote.list.empty.noMatch') : t('purchase:list.empty.noMatch'),
    noMatchBody: order ? t('purchase:order.list.empty.noMatchBody') : t('purchase:list.empty.noMatchBody'),
  };

  const chips: FilterChip[] = [];
  if (status) chips.push({ key: 'status', label: `${t('purchase:list.filter.status')}: ${enumLabel(t, 'purchaseDocStatus', status)}`, onRemove: () => params.setFilter('status', null) });
  if (kind) chips.push({ key: 'kind', label: `${t('purchase:debitNote.list.filter.kind')}: ${enumLabel(t, 'debitNoteKind', kind)}`, onRemove: () => params.setFilter('kind', null) });
  if (derived) chips.push({ key: 'derived', label: `${t('purchase:order.list.filter.billing')}: ${enumLabel(t, 'purchaseDerivedStatus', derived)}`, onRemove: () => params.setFilter('derivedStatus', null) });
  if (reviewState) chips.push({ key: 'review', label: `${t('purchase:list.filter.review')}: ${enumLabel(t, 'reviewState', reviewState)}`, onRemove: () => params.setFilter('reviewState', null) });
  if (supplierId) chips.push({ key: 'supplier', label: `${t('purchase:list.filter.supplier')}: ${supplierValue?.name ?? ''}`, onRemove: () => { setPicked(null); params.setFilter('supplierId', null); } });
  if (dateFrom) chips.push({ key: 'from', label: `${t('purchase:list.filter.from')}: ${formatDate(dateFrom)}`, onRemove: () => params.setFilter('dateFrom', null) });
  if (dateTo) chips.push({ key: 'to', label: `${t('purchase:list.filter.to')}: ${formatDate(dateTo)}`, onRemove: () => params.setFilter('dateTo', null) });
  if (overdue) chips.push({ key: 'overdue', label: t('purchase:list.filter.overdue'), onRemove: () => params.setFilter('overdue', null) });
  const tableId = order ? 'purchase.orders' : debit ? 'purchase.debitNotes' : 'purchase.bills';

  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: copy.search }}
        chips={chips}
        onClearAll={params.clearFilters}
        resultCount={query.data ? t('purchase:list.resultCount', { count: query.data.total }) : undefined}
        actions={order || debit ? undefined : <BillFromOrdersAction />}
      >
        <Select
          aria-label={t('purchase:list.filter.status')}
          options={statusOptions}
          value={status ?? ALL}
          onValueChange={(v) => params.setFilter('status', v === ALL ? null : v)}
          className="w-full md:w-40"
        />
        {debit ? (
          <Select
            aria-label={t('purchase:debitNote.list.filter.kind')}
            options={kindOptions}
            value={kind ?? ALL}
            onValueChange={(v) => params.setFilter('kind', v === ALL ? null : v)}
            className="w-full md:w-44"
          />
        ) : null}
        {order ? (
          <Select
            aria-label={t('purchase:order.list.filter.billing')}
            options={derivedOptions}
            value={derived ?? ALL}
            onValueChange={(v) => params.setFilter('derivedStatus', v === ALL ? null : v)}
            className="w-full md:w-44"
          />
        ) : null}
        <Select
          aria-label={t('purchase:list.filter.review')}
          options={reviewOptions}
          value={reviewState ?? ALL}
          onValueChange={(v) => params.setFilter('reviewState', v === ALL ? null : v)}
          className="w-full md:w-44"
        />
        <PurchaseSupplierCombobox
          value={supplierValue}
          onChange={(c) => {
            setPicked(c);
            params.setFilter('supplierId', c?.id ?? null);
          }}
          placeholder={t('purchase:list.filter.supplier')}
          aria-label={t('purchase:list.filter.supplier')}
          clearable
          className="w-full md:w-56"
        />
        <div className="flex items-center gap-2">
          <Input type="date" aria-label={t('purchase:list.filter.from')} value={dateFrom ?? ''} onChange={(e) => params.setFilter('dateFrom', e.target.value || null)} className="w-full md:w-40" />
          <span aria-hidden="true" className="text-text-muted">
            –
          </span>
          <Input type="date" aria-label={t('purchase:list.filter.to')} value={dateTo ?? ''} onChange={(e) => params.setFilter('dateTo', e.target.value || null)} className="w-full md:w-40" />
        </div>
        {order || debit ? null : (
          <Button type="button" variant={overdue ? 'secondary' : 'outline'} aria-pressed={overdue} onClick={() => params.setFilter('overdue', overdue ? null : 'true')}>
            {t('purchase:list.filter.overdue')}
          </Button>
        )}
      </FilterBar>

      {query.error ? (
        <ReportErrorState error={query.error} onRetry={() => void query.refetch()} what={copy.what} />
      ) : (
        <FadeIn className="flex flex-col gap-3">
          <DataTable
            columns={visibleColumns}
            data={rows}
            loading={query.isLoading}
            sort={params.sort}
            onSortChange={params.setSort}
            getRowId={(row) => row.id}
            tableId={tableId}
            columnChooser
            {...(rows.length ? { totals: { label: t('purchase:list.pageTotal'), cells: { grandTotal: formatMoney(sumMoney(rows.map((r) => r.grandTotal))) } } } : {})}
            onRowClick={(row) => void navigate(purchaseDocumentPath(type, row.id))}
            rowClassName={(row) => (row.id === changedId && flash ? (flash === 'changed' ? rowChangedClass : rowSettledClass) : undefined)}
            emptyState={
              <EmptyState
                variant={hasFilters ? 'search' : 'page'}
                title={hasFilters ? copy.noMatch : copy.emptyTitle}
                description={hasFilters ? copy.noMatchBody : copy.emptyBody}
                action={
                  hasFilters ? (
                    <Button type="button" variant="secondary" onClick={params.clearFilters}>
                      {t('common:actions.clearFilters')}
                    </Button>
                  ) : undefined
                }
              />
            }
          />
          {query.data ? (
            <Pagination
              page={query.data.page}
              pageSize={query.data.pageSize}
              total={query.data.total}
              totalPages={query.data.totalPages}
              onPageChange={params.setPage}
              onPageSizeChange={params.setPageSize}
            />
          ) : null}
        </FadeIn>
      )}
    </div>
  );
}
