import type { StatementTxnFilter, StatementTxnResponse, TxnSelection } from '@books/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans } from 'react-i18next';

import {
  isTxnPosted,
  txnRowClassName,
  txnSelectionLabel,
  useStatementTxns,
  useTxnColumns,
} from '../../entities/statement-txn/index.js';
import { useStatementTranslation } from '../../shared/i18n/index.js';
import { formatCount } from '../../shared/lib/format-count.js';
import { formatMoney, sumMoney } from '../../shared/lib/money.js';
import {
  ApiErrorState,
  Button,
  DataTable,
  Pagination,
  rowChangedClass,
  rowSettledClass,
} from '../../shared/ui/index.js';
import type { SortState } from '../../shared/ui/index.js';

/** The server's cap on a filter-mode selection (`expectedCount`). */
const MAX_FILTER_SELECTION = 10000;

/** What an action (Add against party, Remove from party) needs to know about the current selection. */
export interface ReviewSelection {
  /** The body's `selection`: explicit ids, or the applied filter plus the count the user saw. */
  selection: TxnSelection;
  count: number;
  /** Ids mode only: the selected rows. Empty in filter mode. */
  rows: StatementTxnResponse[];
  /** Money out / money in of the selection. Filter mode reads them from the server's summary. */
  totalDebit: string;
  totalCredit: string;
  mode: 'ids' | 'filter';
  /** How many of the selected rows are posted (ids mode: counted on the page; filter mode: the server's whole-filter figure). */
  postedCount: number;
  /** The applied filter, for actions that need to ask the server about the whole matching set. */
  filter: StatementTxnFilter;
  /** Clears the selection (after success, or when the server says it went stale). */
  clear: () => void;
}

export interface StatementReviewTableProps {
  filter: StatementTxnFilter;
  page: number;
  pageSize: number;
  sort: SortState | null;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onSortChange: (sort: SortState | null) => void;
  /** Show the "Assigned to" column (Assigned and All tabs). */
  showAssignedTo: boolean;
  /** Show checkboxes and the action bar. The caller decides from permissions and the tab. */
  selectable: boolean;
  onOpenTxn: (id: string) => void;
  /** The actions inside the sticky bar, given the current selection. */
  renderActions?: (selection: ReviewSelection) => ReactNode;
  /** Label for the totals line. */
  outLabel?: string;
  inLabel?: string;
  emptyState: ReactNode;
  /** Shown above the table, e.g. a hint about duplicate rows. */
  hint?: ReactNode;
}

/**
 * The transactions table (T-0411 WP-C): filtered `DataTable` with the
 * whole-filter summary, opt-in row selection with the Gmail-style "select all
 * N matching" step (U2), and a sticky action bar. The selection clears
 * whenever the filter, page, page size or sort changes.
 */
export function StatementReviewTable({
  filter,
  page,
  pageSize,
  sort,
  onPageChange,
  onPageSizeChange,
  onSortChange,
  showAssignedTo,
  selectable,
  onOpenTxn,
  renderActions,
  outLabel,
  inLabel,
  emptyState,
  hint,
}: StatementReviewTableProps) {
  const { t } = useStatementTranslation();
  const query = useStatementTxns({
    ...filter,
    page,
    pageSize,
    ...(sort ? { sort: `${sort.key}:${sort.dir}` } : {}),
  });
  const rows = useMemo(() => query.data?.data ?? [], [query.data]);
  const summary = query.data?.summary;
  const total = query.data?.total ?? 0;

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);

  // U2: changing the filter, page, page size or sort (or the tab, which is part of the filter) clears the selection.
  const resetKey = JSON.stringify([filter, page, pageSize, sort]);
  useEffect(() => {
    setSelectedIds(new Set());
    setAllMatching(false);
  }, [resetKey]);

  // A refetch can drop rows from the page (someone else assigned them): never keep a selected id that is no longer shown.
  useEffect(() => {
    setSelectedIds((current) => {
      const onPage = new Set(rows.map((row) => row.id));
      const kept = new Set([...current].filter((id) => onPage.has(id)));
      return kept.size === current.size ? current : kept;
    });
  }, [rows]);

  const clear = useCallback(() => {
    setSelectedIds(new Set());
    setAllMatching(false);
  }, []);

  const columns = useTxnColumns({ showAssignedTo });

  // T-0807 D8: a row that turns posted while it is on screen flashes once, then settles. The flash is a
  // background colour transition only; the global reduced-motion block makes it instant.
  const postedSeen = useRef<{ key: string; unposted: Set<string> }>({ key: '', unposted: new Set() });
  const flashTimers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  useEffect(
    () => () => {
      for (const timer of flashTimers.current) clearTimeout(timer);
    },
    [],
  );
  const [flash, setFlash] = useState<ReadonlyMap<string, 'changed' | 'settled'>>(new Map());
  useEffect(() => {
    const seen = postedSeen.current;
    if (seen.key !== resetKey) {
      postedSeen.current = { key: resetKey, unposted: new Set(rows.filter((row) => !isTxnPosted(row)).map((row) => row.id)) };
      return;
    }
    const nowPosted = rows.filter((row) => isTxnPosted(row) && seen.unposted.has(row.id)).map((row) => row.id);
    seen.unposted = new Set(rows.filter((row) => !isTxnPosted(row)).map((row) => row.id));
    if (nowPosted.length === 0) return;
    setFlash(new Map(nowPosted.map((id) => [id, 'changed'] as const)));
    for (const timer of flashTimers.current) clearTimeout(timer);
    flashTimers.current = [
      setTimeout(() => setFlash(new Map(nowPosted.map((id) => [id, 'settled'] as const))), 60),
      setTimeout(() => setFlash(new Map()), 3000),
    ];
  }, [rows, resetKey]);

  if (query.error && !query.data) {
    return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('statement:txns.what')} />;
  }

  const selectableRows = rows.filter((row) => row.duplicateOf === null);
  const allOnPageSelected = selectableRows.length > 0 && selectableRows.every((row) => selectedIds.has(row.id));
  const canOfferAllMatching = allOnPageSelected && !allMatching && total > selectableRows.length && total <= MAX_FILTER_SELECTION;
  const tooManyToSelectAll = allOnPageSelected && total > MAX_FILTER_SELECTION;

  const selectedRows = rows.filter((row) => selectedIds.has(row.id));
  const count = allMatching ? total : selectedRows.length;
  const idsTotalDebit = sumMoney(selectedRows.map((row) => row.debit ?? '0.00'));
  const idsTotalCredit = sumMoney(selectedRows.map((row) => row.credit ?? '0.00'));

  const selection: ReviewSelection | null =
    count === 0
      ? null
      : allMatching
        ? {
            mode: 'filter',
            selection: { mode: 'filter', filter, expectedCount: total },
            count,
            rows: [],
            totalDebit: summary?.totalDebit ?? '0.00',
            totalCredit: summary?.totalCredit ?? '0.00',
            postedCount: summary?.postedCount ?? 0,
            filter,
            clear,
          }
        : {
            mode: 'ids',
            selection: { mode: 'ids', ids: selectedRows.map((row) => row.id) },
            count,
            rows: selectedRows,
            totalDebit: idsTotalDebit,
            totalCredit: idsTotalCredit,
            postedCount: selectedRows.filter(isTxnPosted).length,
            filter,
            clear,
          };

  return (
    <div className="flex flex-col gap-3">
      {summary ? (
        <p
          className="rounded-md border border-border bg-surface px-4 py-2 text-sm tabular-nums text-text-muted shadow-card"
          aria-live="polite"
        >
          <Trans
            t={t}
            i18nKey="statement:txns.summary.line"
            count={summary.count}
            values={{
              n: formatCount(summary.count),
              outLabel: outLabel ?? t('statement:txns.summary.out'),
              inLabel: inLabel ?? t('statement:txns.summary.in'),
              debit: formatMoney(summary.totalDebit),
              credit: formatMoney(summary.totalCredit),
            }}
            components={{ b: <strong className="font-semibold text-text" /> }}
          />
        </p>
      ) : null}

      {hint ? <div className="text-sm text-text-muted">{hint}</div> : null}

      {selectable && (canOfferAllMatching || allMatching || tooManyToSelectAll) ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-info bg-info-subtle px-4 py-2 text-sm text-text"
        >
          {allMatching ? (
            <>
              <span>{t('statement:txns.selection.allMatching', { total: formatCount(total) })}</span>
              <button type="button" onClick={clear} className="font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {t('statement:txns.selection.clearSelection')}
              </button>
            </>
          ) : canOfferAllMatching ? (
            <>
              <span>{t('statement:txns.selection.pageSelected', { n: formatCount(selectableRows.length) })}</span>
              <button
                type="button"
                onClick={() => setAllMatching(true)}
                className="font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t('statement:txns.selection.selectAllMatching', { total: formatCount(total) })}
              </button>
            </>
          ) : (
            <span>
              {t('statement:txns.selection.overCap', {
                n: formatCount(selectableRows.length),
                total: formatCount(total),
                max: formatCount(MAX_FILTER_SELECTION),
              })}
            </span>
          )}
        </div>
      ) : null}

      <DataTable
        tableId="statement.txns"
        columnChooser
        density="compact"
        columns={columns}
        data={rows}
        loading={query.isLoading}
        sort={sort}
        onSortChange={onSortChange}
        onRowClick={(row) => onOpenTxn(row.id)}
        getRowId={(row) => row.id}
        rowClassName={(row) => {
          const state = flash.get(row.id);
          return state ? (state === 'changed' ? rowChangedClass : rowSettledClass) : txnRowClassName(row);
        }}
        emptyState={emptyState}
        {...(selectable
          ? {
              selection: {
                selectedIds: allMatching ? new Set(selectableRows.map((row) => row.id)) : selectedIds,
                onSelectedIdsChange: (ids: Set<string>) => {
                  setAllMatching(false);
                  setSelectedIds(ids);
                },
                isRowSelectable: (row: StatementTxnResponse) => row.duplicateOf === null,
                getRowLabel: (txn: StatementTxnResponse) => txnSelectionLabel(t, txn),
                selectAllLabel: t('statement:txns.selection.selectAllPage'),
              },
            }
          : {})}
      />

      {rows.length > 0 || query.isLoading ? (
        <Pagination
          page={query.data?.page ?? page}
          pageSize={query.data?.pageSize ?? pageSize}
          total={total}
          totalPages={query.data?.totalPages ?? 1}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
        />
      ) : null}

      {selectable && selection && renderActions ? (
        <div
          role="region"
          aria-label={t('statement:txns.selection.barLabel')}
          className="sticky bottom-4 z-20 flex flex-col gap-2 rounded-lg border border-border bg-surface-elevated p-3 shadow-lg sm:flex-row sm:items-center sm:justify-between"
        >
          <p aria-live="polite" className="text-sm tabular-nums text-text">
            <Trans
              t={t}
              i18nKey="statement:txns.selection.bar"
              values={{
                n: formatCount(selection.count),
                out: formatMoney(selection.totalDebit),
                in: formatMoney(selection.totalCredit),
              }}
              components={{ b: <strong className="font-semibold" /> }}
            />
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={clear}>
              {t('statement:txns.selection.clear')}
            </Button>
            {renderActions(selection)}
          </div>
        </div>
      ) : null}
    </div>
  );
}
