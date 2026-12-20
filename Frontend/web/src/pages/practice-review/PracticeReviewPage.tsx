import type { QueueItemView, QueueState } from '@books/shared';
import { Inbox, Keyboard } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import type { QueueSort, QueueViewState } from '../../entities/review-queue/index.js';
import {
  BULK_SELECTION_CAP,
  ShortcutsDialog,
  bulkBlocker,
  clearInboxMemory,
  effectiveSort,
  hasActiveFilters,
  parseQueueSearch,
  readInboxMemory,
  saveInboxMemory,
  clearedFilters,
  useQueueCache,
  useReviewQueue,
  useReviewQueueSummary,
} from '../../entities/review-queue/index.js';
import { writeQueueSearch } from '../../entities/review-queue/index.js';
import { BulkApproveFlow } from '../../features/bulk-approve-review/index.js';
import { useKeyboardShortcuts } from '../../shared/hooks/useKeyboardShortcuts.js';
import { useReducedMotion } from '../../shared/hooks/useReducedMotion.js';
import { useReviewTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, EmptyState, Kbd, PageContainer, PageHeader, SegmentedControl, StatusChip } from '../../shared/ui/index.js';
import { ReviewQueueFilters } from '../../widgets/review-queue-filters/index.js';
import type { ReviewQueueFiltersHandle } from '../../widgets/review-queue-filters/index.js';
import { ReviewQueueSummary } from '../../widgets/review-queue-summary/index.js';
import { BulkSelectionBar, ReviewQueueTable } from '../../widgets/review-queue-table/index.js';
import type { ReviewQueueTableHandle } from '../../widgets/review-queue-table/index.js';

/** How long an approved row flashes and fades before it leaves the list. */
const LEAVE_MS = 450;

/** `/practice/review` (T-1102): everything the firm's clients submitted, across clients, worked from the keyboard. */
export function PracticeReviewPage() {
  const { t } = useReviewTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = useMemo(() => parseQueueSearch(params), [params]);
  const viewKey = useMemo(() => writeQueueSearch(view).toString(), [view]);
  const reducedMotion = useReducedMotion();

  const queue = useReviewQueue(view);
  const summary = useReviewQueueSummary(view);
  const cache = useQueueCache();
  const rows = queue.rows;
  const sort = effectiveSort(view);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [cursorId, setCursorId] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const [bulkRows, setBulkRows] = useState<QueueItemView[] | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [leaving, setLeaving] = useState<Set<string>>(new Set());
  const tableRef = useRef<ReviewQueueTableHandle>(null);
  const filtersRef = useRef<ReviewQueueFiltersHandle>(null);
  const restored = useRef(false);

  // Restore what the inbox looked like before a visit to the review screen (D7: Esc keeps scroll and selection).
  useEffect(() => {
    if (restored.current || rows.length === 0) return;
    restored.current = true;
    const memory = readInboxMemory(viewKey);
    clearInboxMemory();
    if (!memory) return;
    const present = new Set(rows.map((r) => r.id));
    setSelected(new Set(memory.selected.filter((id) => present.has(id))));
    if (memory.cursorId && present.has(memory.cursorId)) setCursorId(memory.cursorId);
    requestAnimationFrame(() => tableRef.current?.setScrollTop(memory.scrollY));
  }, [rows, viewKey]);

  const updateView = useCallback(
    (next: QueueViewState, push = false) => {
      setParams(writeQueueSearch(next), { replace: !push });
      setSelected(new Set());
      setCursorId(null);
    },
    [setParams],
  );

  const knownClients = useMemo(() => new Map(rows.map((r) => [r.company.id, r.company.name] as const)), [rows]);

  const open = useCallback(
    (row: QueueItemView) => {
      saveInboxMemory({ view: viewKey, scrollY: tableRef.current?.getScrollTop() ?? 0, selected: [...selected], cursorId: row.id });
      const search = viewKey ? `?${viewKey}` : '';
      void navigate(`/practice/review/${row.company.id}/${row.id}${search}`, { state: { company: row.company } });
    },
    [navigate, selected, viewKey],
  );

  const selectedRows = useMemo(() => rows.filter((r) => selected.has(r.id) && bulkBlocker(r) === null), [rows, selected]);

  const moveCursor = useCallback(
    (delta: 1 | -1) => {
      if (rows.length === 0) return;
      const index = cursorId ? rows.findIndex((r) => r.id === cursorId) : -1;
      const nextIndex = Math.min(rows.length - 1, Math.max(0, index + delta));
      const next = rows[nextIndex];
      if (next) {
        setCursorId(next.id);
        setFocusTick((n) => n + 1);
      }
      // At the end of what is loaded, keep going: the next page arrives under the cursor.
      if (delta === 1 && nextIndex === rows.length - 1 && queue.hasNextPage && !queue.isFetchingNextPage) void queue.fetchNextPage();
    },
    [rows, cursorId, queue],
  );

  const cursorRow = cursorId ? rows.find((r) => r.id === cursorId) : undefined;

  useKeyboardShortcuts({
    j: () => moveCursor(1),
    k: () => moveCursor(-1),
    x: () => {
      if (!cursorRow || view.tab !== 'submitted' || bulkBlocker(cursorRow) !== null) return;
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(cursorRow.id)) next.delete(cursorRow.id);
        else if (next.size < BULK_SELECTION_CAP) next.add(cursorRow.id);
        return next;
      });
    },
    Enter: () => cursorRow && open(cursorRow),
    o: () => cursorRow && open(cursorRow),
    A: () => {
      if (view.tab === 'submitted' && selectedRows.length > 0) setBulkRows(selectedRows);
    },
    '/': () => filtersRef.current?.focusSearch(),
    '?': () => setHelpOpen(true),
  }, bulkRows === null);

  const approved = useCallback(
    (ids: string[]) => {
      setLeaving((prev) => new Set([...prev, ...ids]));
      window.setTimeout(
        () => {
          const gone = new Set(ids);
          cache.removeRows(gone);
          setLeaving((prev) => new Set([...prev].filter((id) => !gone.has(id))));
          setSelected((prev) => new Set([...prev].filter((id) => !gone.has(id))));
          void cache.refreshCounts();
        },
        reducedMotion ? 0 : LEAVE_MS,
      );
    },
    [cache, reducedMotion],
  );

  const counts = summary.data;
  const tabOptions: { value: QueueState; label: string }[] = [
    { value: 'submitted', label: counts ? t('review:inbox.tab.submittedCount', { count: counts.submitted.count }) : t('review:inbox.tab.submitted') },
    { value: 'returned', label: counts ? t('review:inbox.tab.returnedCount', { count: counts.returned.count }) : t('review:inbox.tab.returned') },
    { value: 'decided', label: t('review:inbox.tab.decided') },
  ];

  if (queue.firmId === null) {
    return <EmptyState title={t('review:inbox.noFirm')} />;
  }

  const filtered = hasActiveFilters(view);
  const emptyState = filtered ? (
    <EmptyState
      title={t('review:inbox.empty.filtered')}
      action={
        <Button type="button" variant="secondary" onClick={() => updateView(clearedFilters(view))}>
          {t('common:actions.clearFilters')}
        </Button>
      }
    />
  ) : (
    <EmptyState title={t(`review:inbox.empty.${view.tab}`)} description={t(`review:inbox.empty.${view.tab}Hint`)} />
  );

  return (
    <PageContainer width="wide">
      <PageHeader
        title={t('review:inbox.title')}
        description={t('review:inbox.description')}
        icon={Inbox}
        meta={
          counts ? (
            <>
              <StatusChip tone="info">{t('review:inbox.meta.waiting', { count: counts.submitted.count })}</StatusChip>
              {counts.submitted.overSla > 0 ? <StatusChip tone="danger">{t('review:inbox.meta.overSla', { count: counts.submitted.overSla })}</StatusChip> : null}
            </>
          ) : undefined
        }
        actions={
          <Button type="button" variant="ghost" size="sm" onClick={() => setHelpOpen(true)}>
            <Keyboard aria-hidden="true" className="h-4 w-4" />
            {t('review:inbox.shortcuts')}
            <Kbd>?</Kbd>
          </Button>
        }
      />
      <ReviewQueueSummary summary={summary.data} loading={summary.isLoading} />

      <SegmentedControl
        aria-label={t('review:inbox.tab.label')}
        options={tabOptions}
        value={view.tab}
        onValueChange={(value) => updateView({ ...view, tab: value as QueueState, sort: null }, true)}
        className="self-start"
      />

      <ReviewQueueFilters ref={filtersRef} state={view} onChange={(next) => updateView(next)} summary={summary.data} knownClients={knownClients} />

      {queue.error ? (
        <ApiErrorState error={queue.error} onRetry={() => void queue.refetch()} what={t('review:inbox.what')} />
      ) : (
        <ReviewQueueTable
          ref={tableRef}
          rows={rows}
          tab={view.tab}
          loading={queue.isLoading}
          sort={sort}
          onSortChange={(next: QueueSort | null) => updateView({ ...view, sort: next })}
          selected={selected}
          onSelectedChange={setSelected}
          cursorId={cursorId}
          onCursorChange={setCursorId}
          focusTick={focusTick}
          onOpen={open}
          leavingIds={leaving}
          hasMore={queue.hasNextPage}
          loadingMore={queue.isFetchingNextPage}
          onLoadMore={() => void queue.fetchNextPage()}
          emptyState={emptyState}
          slaHours={counts?.slaHours}
        />
      )}

      {view.tab === 'submitted' ? (
        <BulkSelectionBar
          selectedCount={selected.size}
          approvableCount={selectedRows.length}
          onApprove={() => setBulkRows(selectedRows)}
          onClear={() => setSelected(new Set())}
        />
      ) : null}
      {bulkRows ? <BulkApproveFlow rows={bulkRows} onClose={() => setBulkRows(null)} onApproved={approved} /> : null}
      <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} scope="inbox" />
    </PageContainer>
  );
}
