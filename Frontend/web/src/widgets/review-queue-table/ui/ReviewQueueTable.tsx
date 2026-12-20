import type { QueueItemView, QueueState } from '@books/shared';
import { ArrowDown, ArrowUp, ChevronsUpDown, MessageSquare, TriangleAlert } from 'lucide-react';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { reviewWarningHeadline } from '../../../entities/review-item/index.js';
import { AgeChip, BULK_SELECTION_CAP, bulkBlocker, defaultSort } from '../../../entities/review-queue/index.js';
import type { QueueSort, QueueSortKey } from '../../../entities/review-queue/index.js';
import { enumLabel, useReviewTranslation } from '../../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { Button, Checkbox, Skeleton, cn, rowChangedClass } from '../../../shared/ui/index.js';

/** Fixed row height, so a long list can be windowed without measuring (T-1102 D3). */
const ROW_HEIGHT = 44;
/** Above this many loaded rows only the visible window is rendered. */
export const VIRTUALISE_AFTER = 200;
const OVERSCAN = 12;

export interface ReviewQueueTableHandle {
  getScrollTop: () => number;
  setScrollTop: (top: number) => void;
}

export interface ReviewQueueTableProps {
  /**
   * `firm` (default): the cross-client queue. `company`: one company's own approvals, so there is
   * no Client column (T-1103 D2).
   */
  mode?: 'firm' | 'company';
  rows: readonly QueueItemView[];
  tab: QueueState;
  /** First load: skeleton rows. */
  loading: boolean;
  sort: QueueSort;
  /** `null` returns to the tab's default order. */
  onSortChange: (sort: QueueSort | null) => void;
  selected: ReadonlySet<string>;
  onSelectedChange: (next: Set<string>) => void;
  /** The row the keyboard cursor is on. */
  cursorId: string | null;
  onCursorChange: (id: string) => void;
  /** Bumped by the page when the keyboard moved the cursor: the row takes focus. */
  focusTick: number;
  onOpen: (row: QueueItemView) => void;
  /** Rows that were just approved: they flash, then fade out. */
  leavingIds: ReadonlySet<string>;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  emptyState: ReactNode;
  /** The firm's SLA in hours, when known: a document nearing it gets a `warning` age chip. */
  slaHours?: number | undefined;
}

function SortHeader({ sortKey, label, sort, onSort, right }: { sortKey: QueueSortKey; label: string; sort: QueueSort; onSort: (key: QueueSortKey) => void; right?: boolean }) {
  const Icon = sort.key === sortKey ? (sort.dir === 'asc' ? ArrowUp : ArrowDown) : ChevronsUpDown;
  return (
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      className={cn(
        'inline-flex items-center gap-1 rounded-sm font-medium hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        right && 'flex-row-reverse',
      )}
    >
      {label}
      <Icon aria-hidden="true" className="h-3.5 w-3.5" />
    </button>
  );
}

/**
 * The cross-client queue as a compact table (T-1102 D3). Keyset-paged by the page ("Load more"),
 * windowed once more than 200 rows are loaded so 1,000 stay smooth. Rows that cannot be part of a
 * bulk approval show a disabled checkbox with the reason. The keyboard cursor row takes focus, so
 * the focus ring follows `j` and `k`.
 */
export const ReviewQueueTable = forwardRef<ReviewQueueTableHandle, ReviewQueueTableProps>(function ReviewQueueTable(
  { mode = 'firm', rows, tab, loading, sort, onSortChange, selected, onSelectedChange, cursorId, onCursorChange, focusTick, onOpen, leavingIds, hasMore, loadingMore, onLoadMore, emptyState, slaHours },
  ref,
) {
  const { t } = useReviewTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewHeight, setViewHeight] = useState(600);
  const frame = useRef(0);
  const showSelect = tab === 'submitted';
  const showClient = mode === 'firm';
  const columnCount = 8 + (showSelect ? 1 : 0) + (showClient ? 1 : 0);
  const virtual = rows.length > VIRTUALISE_AFTER;

  useImperativeHandle(
    ref,
    () => ({
      getScrollTop: () => scrollRef.current?.scrollTop ?? 0,
      setScrollTop: (top) => {
        if (scrollRef.current) scrollRef.current.scrollTop = top;
        setScrollTop(top);
      },
    }),
    [],
  );

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    setViewHeight(el.clientHeight);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setViewHeight(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const onScroll = useCallback(() => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      if (scrollRef.current) setScrollTop(scrollRef.current.scrollTop);
    });
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // Keep the cursor row on screen, and give it focus after a keyboard move.
  const cursorIndex = cursorId ? rows.findIndex((r) => r.id === cursorId) : -1;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || cursorIndex < 0) return;
    const top = cursorIndex * ROW_HEIGHT;
    const headerHeight = ROW_HEIGHT * 0.75;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + ROW_HEIGHT + headerHeight > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW_HEIGHT + headerHeight - el.clientHeight;
    setScrollTop(el.scrollTop);
    if (focusTick > 0) {
      requestAnimationFrame(() => el.querySelector<HTMLElement>(`[data-row-id="${cursorId}"]`)?.focus({ preventScroll: true }));
    }
    // Only a cursor move or a keyboard request re-aims the view, not every re-render.
  }, [cursorIndex, cursorId, focusTick]);

  const first = virtual ? Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN) : 0;
  const last = virtual ? Math.min(rows.length, Math.ceil((scrollTop + viewHeight) / ROW_HEIGHT) + OVERSCAN) : rows.length;
  const visible = rows.slice(first, last);

  const selectable = rows.filter((r) => bulkBlocker(r) === null);
  const selectedSelectable = selectable.filter((r) => selected.has(r.id)).length;

  function toggle(row: QueueItemView, checked: boolean) {
    const next = new Set(selected);
    if (checked) {
      if (next.size >= BULK_SELECTION_CAP) return;
      next.add(row.id);
    } else {
      next.delete(row.id);
    }
    onSelectedChange(next);
  }

  function toggleAll(checked: boolean) {
    const next = new Set(selected);
    for (const row of selectable) {
      if (!checked) next.delete(row.id);
      else if (next.size < BULK_SELECTION_CAP) next.add(row.id);
    }
    onSelectedChange(next);
  }

  function ariaSort(key: QueueSortKey): 'ascending' | 'descending' | 'none' {
    return sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none';
  }

  function nextSort(key: QueueSortKey): QueueSort | null {
    if (sort.key !== key) return { key, dir: key === 'amount' ? 'desc' : 'asc' };
    const reverse: QueueSort = { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' };
    // Back to the default order after the second flip, so a sort is always one click from undone.
    const def = defaultSort(tab);
    return reverse.key === def.key && reverse.dir === def.dir ? null : reverse;
  }

  const th = 'h-9 whitespace-nowrap border-b border-border bg-surface-muted px-3 text-left text-xs font-medium uppercase tracking-wide text-text-muted';
  const td = 'px-3 align-middle';

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={scrollRef}
        onScroll={onScroll}
        data-review-scroll=""
        className="relative max-h-[calc(100vh-22rem)] min-h-[16rem] overflow-auto rounded-lg border border-border bg-surface shadow-card"
      >
        <table className="w-full min-w-[56rem] border-collapse text-sm" aria-rowcount={rows.length}>
          <caption className="sr-only">{t('review:inbox.table.caption')}</caption>
          <thead className="sticky top-0 z-10">
            <tr>
              {showSelect ? (
                <th scope="col" className={cn(th, 'w-10')}>
                  <Checkbox
                    aria-label={t('review:inbox.table.selectAll')}
                    checked={selectable.length > 0 && selectedSelectable === selectable.length}
                    indeterminate={selectedSelectable > 0 && selectedSelectable < selectable.length}
                    disabled={selectable.length === 0}
                    onChange={(e) => toggleAll(e.target.checked)}
                  />
                </th>
              ) : null}
              {showClient ? (
                <th scope="col" className={th}>
                  {t('review:inbox.table.client')}
                </th>
              ) : null}
              <th scope="col" className={cn(th, 'hidden lg:table-cell')}>
                {t('review:inbox.table.type')}
              </th>
              <th scope="col" className={th}>
                {t('review:inbox.table.description')}
              </th>
              <th scope="col" className={th} aria-sort={ariaSort('documentDate')}>
                <SortHeader sortKey="documentDate" label={t('review:inbox.table.date')} sort={sort} onSort={(k) => onSortChange(nextSort(k))} />
              </th>
              <th scope="col" className={cn(th, 'text-right')} aria-sort={ariaSort('amount')}>
                <SortHeader sortKey="amount" label={t('review:inbox.table.amount')} sort={sort} onSort={(k) => onSortChange(nextSort(k))} right />
              </th>
              <th scope="col" className={th} aria-sort={ariaSort(tab === 'submitted' ? 'submittedAt' : 'stateChangedAt')}>
                <SortHeader sortKey={tab === 'submitted' ? 'submittedAt' : 'stateChangedAt'} label={tab === 'submitted' ? t('review:inbox.table.waiting') : t('review:inbox.table.changed')} sort={sort} onSort={(k) => onSortChange(nextSort(k))} />
              </th>
              <th scope="col" className={cn(th, 'hidden xl:table-cell')}>
                {t('review:inbox.table.submittedBy')}
              </th>
              <th scope="col" className={cn(th, 'w-10')}>
                <span className="sr-only">{t('review:inbox.table.warnings')}</span>
              </th>
              <th scope="col" className={cn(th, 'w-12')}>
                <span className="sr-only">{t('review:inbox.table.comments')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 8 }, (_, i) => (
                <tr key={i} style={{ height: ROW_HEIGHT }} className="border-t border-border">
                  <td colSpan={columnCount} className={td}>
                    <Skeleton className="h-4 w-full" />
                  </td>
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columnCount}>{emptyState}</td>
              </tr>
            ) : (
              <>
                {first > 0 ? (
                  <tr aria-hidden="true" style={{ height: first * ROW_HEIGHT }}>
                    <td colSpan={columnCount} />
                  </tr>
                ) : null}
                {visible.map((row, offset) => {
                  const blocker = bulkBlocker(row);
                  const isCursor = row.id === cursorId;
                  const leaving = leavingIds.has(row.id);
                  const warnings = row.warningCodes.map((code) => reviewWarningHeadline(code));
                  return (
                    <tr
                      key={row.id}
                      data-row-id={row.id}
                      aria-rowindex={first + offset + 2}
                      aria-selected={showSelect ? selected.has(row.id) : undefined}
                      aria-current={isCursor ? 'true' : undefined}
                      tabIndex={isCursor ? 0 : -1}
                      style={{ height: ROW_HEIGHT }}
                      onClick={() => {
                        onCursorChange(row.id);
                        onOpen(row);
                      }}
                      className={cn(
                        'cursor-pointer border-t border-border transition-opacity duration-slower ease-enter hover:bg-surface-muted',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                        isCursor && 'bg-surface-muted',
                        selected.has(row.id) && 'bg-primary-subtle',
                        leaving && cn(rowChangedClass, 'opacity-0'),
                      )}
                    >
                      {showSelect ? (
                        <td className={td} onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            aria-label={t('review:inbox.table.selectRow', { client: showClient ? row.company.name : '', number: row.documentNumber ?? row.description ?? '' })}
                            checked={selected.has(row.id)}
                            disabled={blocker !== null}
                            title={blocker ? t(`review:inbox.bulk.unselectable.${blocker}`) : undefined}
                            onChange={(e) => toggle(row, e.target.checked)}
                          />
                        </td>
                      ) : null}
                      {showClient ? (
                        <td className={cn(td, 'max-w-[14rem]')}>
                          <div className="truncate font-medium text-text">{row.company.name}</div>
                          {row.company.gstin ? <div className="truncate text-xs tabular-nums text-text-muted">{row.company.gstin}</div> : null}
                        </td>
                      ) : null}
                      <td className={cn(td, 'hidden whitespace-nowrap lg:table-cell')}>{enumLabel(t, 'reviewDocumentType', row.documentType as never)}</td>
                      <td className={cn(td, 'max-w-[16rem]')}>
                        <div className="truncate text-text">{row.description ?? row.counterpartyName ?? '—'}</div>
                        {row.documentNumber ? <div className="truncate text-xs text-text-muted">{row.documentNumber}</div> : null}
                      </td>
                      <td className={cn(td, 'whitespace-nowrap tabular-nums')}>{formatDate(row.documentDate)}</td>
                      <td className={cn(td, 'whitespace-nowrap text-right tabular-nums')}>{formatMoney(row.amount)}</td>
                      <td className={td}>
                        {tab === 'submitted' ? (
                          <AgeChip ageHours={row.ageHours} overSla={row.overSla} slaHours={slaHours} />
                        ) : (
                          <span className="whitespace-nowrap tabular-nums text-text-muted">{formatDateTime(row.stateChangedAt)}</span>
                        )}
                      </td>
                      <td className={cn(td, 'hidden max-w-[10rem] truncate xl:table-cell')}>{row.submittedBy.name}</td>
                      <td className={td}>
                        {warnings.length > 0 ? (
                          <span title={warnings.join('\n')} className="inline-flex text-warning">
                            <TriangleAlert aria-hidden="true" className="h-4 w-4" />
                            <span className="sr-only">{t('review:inbox.table.hasWarnings', { count: warnings.length })}: {warnings.join('. ')}</span>
                          </span>
                        ) : null}
                      </td>
                      <td className={td}>
                        {row.commentCount > 0 ? (
                          <span className="inline-flex items-center gap-1 text-xs tabular-nums text-text-muted">
                            <MessageSquare aria-hidden="true" className="h-3.5 w-3.5" />
                            {row.commentCount}
                            <span className="sr-only">{t('review:inbox.table.commentCount', { count: row.commentCount })}</span>
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
                {last < rows.length ? (
                  <tr aria-hidden="true" style={{ height: (rows.length - last) * ROW_HEIGHT }}>
                    <td colSpan={columnCount} />
                  </tr>
                ) : null}
              </>
            )}
          </tbody>
        </table>
      </div>
      {!loading && rows.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-text-muted">
          <span aria-live="polite">{t('review:inbox.table.loaded', { count: rows.length })}</span>
          {hasMore ? (
            <Button type="button" variant="outline" size="sm" loading={loadingMore} onClick={onLoadMore}>
              {t('review:inbox.table.loadMore')}
            </Button>
          ) : (
            <span>{t('review:inbox.table.end')}</span>
          )}
        </div>
      ) : null}
    </div>
  );
});
