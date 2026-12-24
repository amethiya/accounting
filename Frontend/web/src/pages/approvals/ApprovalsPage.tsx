import type { QueueCompanyRef, QueueItemView } from '@books/shared';
import { Keyboard, ListChecks } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { useCompanyProfile } from '../../entities/company/index.js';
import { useCompanySettings } from '../../entities/company-settings/index.js';
import { toQueueRow, useActingCompanyId, useInvalidateReview, useReviewItems } from '../../entities/review-item/index.js';
import { BULK_SELECTION_CAP, QUEUE_SORT_KEYS, ShortcutsDialog, bulkBlocker, defaultSort } from '../../entities/review-queue/index.js';
import type { QueueSort } from '../../entities/review-queue/index.js';
import { BulkApproveFlow } from '../../features/bulk-approve-review/index.js';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue.js';
import { useKeyboardShortcuts } from '../../shared/hooks/useKeyboardShortcuts.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useReducedMotion } from '../../shared/hooks/useReducedMotion.js';
import { useReviewTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, EmptyState, Kbd, PageContainer, PageHeader, SearchInput } from '../../shared/ui/index.js';
import { BulkSelectionBar, ReviewQueueTable } from '../../widgets/review-queue-table/index.js';
import type { ReviewQueueTableHandle } from '../../widgets/review-queue-table/index.js';

/** How long an approved row flashes and fades before it leaves the list. */
const LEAVE_MS = 450;
const SEARCH_MIN = 2;

function parseSort(raw: string | null): QueueSort | null {
  const match = /^([a-zA-Z]+):(asc|desc)$/.exec(raw ?? '');
  const key = QUEUE_SORT_KEYS.find((k) => k === match?.[1]);
  return key && match ? { key, dir: match[2] as 'asc' | 'desc' } : null;
}

/** `/approvals` (T-1103 D2): documents waiting for the signed-in user to approve, in this company. */
export function ApprovalsPage() {
  const { t } = useReviewTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const reducedMotion = useReducedMotion();
  const companyId = useActingCompanyId();
  const canSeeSettings = usePermission('settings.view');
  const invalidate = useInvalidateReview();
  const profile = useCompanyProfile(companyId);
  const settings = useCompanySettings();

  const sort = parseSort(params.get('sort')) ?? defaultSort('submitted');
  const [searchText, setSearchText] = useState(params.get('q') ?? '');
  const debounced = useDebouncedValue(searchText.trim(), 300);
  const search = debounced.length >= SEARCH_MIN ? debounced : '';

  const list = useReviewItems({ awaiting: 'me', state: ['submitted'], ...(search ? { search } : {}), sort: `${sort.key}:${sort.dir}` });

  const company = useMemo<QueueCompanyRef>(
    () => ({ id: companyId ?? '', name: profile.data?.name ?? t('review:approvals.thisCompany'), gstin: profile.data?.gstin ?? null }),
    [companyId, profile.data, t],
  );
  const rows = useMemo<QueueItemView[]>(() => list.rows.map((item) => toQueueRow(item, company)), [list.rows, company]);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [cursorId, setCursorId] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const [bulkRows, setBulkRows] = useState<QueueItemView[] | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [leaving, setLeaving] = useState<Set<string>>(new Set());
  const tableRef = useRef<ReviewQueueTableHandle>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const writeParams = useCallback(
    (change: { sort?: QueueSort | null; q?: string }) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (change.sort !== undefined) {
            if (change.sort) next.set('sort', `${change.sort.key}:${change.sort.dir}`);
            else next.delete('sort');
          }
          if (change.q !== undefined) {
            if (change.q) next.set('q', change.q);
            else next.delete('q');
          }
          return next;
        },
        { replace: true },
      );
      setSelected(new Set());
      setCursorId(null);
    },
    [setParams],
  );

  useEffect(() => {
    if ((params.get('q') ?? '') !== search) writeParams({ q: search });
  }, [search, params, writeParams]);

  const open = useCallback(
    (row: QueueItemView) => {
      const qs = params.toString();
      void navigate(`/approvals/${row.id}${qs ? `?${qs}` : ''}`);
    },
    [navigate, params],
  );

  const selectedRows = useMemo(() => rows.filter((r) => selected.has(r.id) && bulkBlocker(r) === null), [rows, selected]);
  const cursorRow = cursorId ? rows.find((r) => r.id === cursorId) : undefined;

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
      if (delta === 1 && nextIndex === rows.length - 1 && list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
    },
    [rows, cursorId, list],
  );

  useKeyboardShortcuts(
    {
      j: () => moveCursor(1),
      k: () => moveCursor(-1),
      x: () => {
        if (!cursorRow || bulkBlocker(cursorRow) !== null) return;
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
        if (selectedRows.length > 0) setBulkRows(selectedRows);
      },
      '/': () => searchRef.current?.focus(),
      '?': () => setHelpOpen(true),
    },
    bulkRows === null,
  );

  const approved = useCallback(
    (ids: string[]) => {
      setLeaving((prev) => new Set([...prev, ...ids]));
      window.setTimeout(
        () => {
          const gone = new Set(ids);
          setLeaving((prev) => new Set([...prev].filter((id) => !gone.has(id))));
          setSelected((prev) => new Set([...prev].filter((id) => !gone.has(id))));
          // The server decides what is still waiting: reload this list and the nav count together.
          void invalidate();
        },
        reducedMotion ? 0 : LEAVE_MS,
      );
    },
    [invalidate, reducedMotion],
  );

  if (companyId === null) return <EmptyState title={t('review:approvals.noCompany')} />;

  // Why the list is empty (D3): under practice review the accountant approves, not this company.
  const review = settings.data?.review;
  const underPractice = !!review && review.effective.some((e) => e.policy === 'practice');
  const firm = review?.managingFirm?.name ?? null;
  const emptyState = search ? (
    <EmptyState title={t('review:approvals.empty.filtered')} />
  ) : (
    <EmptyState
      title={t('review:approvals.empty.title')}
      description={
        underPractice
          ? firm
            ? t('review:approvals.empty.practiceHint', { firm })
            : t('review:approvals.empty.practiceHintNoName')
          : t('review:approvals.empty.internalHint')
      }
      action={
        underPractice && canSeeSettings ? (
          <Button asChild variant="secondary">
            <Link to="/settings/review">{t('review:approvals.empty.settings')}</Link>
          </Button>
        ) : undefined
      }
    />
  );

  return (
    <PageContainer width="wide">
      <PageHeader
        title={t('review:approvals.title')}
        description={t('review:approvals.description')}
        icon={ListChecks}
        actions={
          <Button type="button" variant="ghost" size="sm" onClick={() => setHelpOpen(true)}>
            <Keyboard aria-hidden="true" className="h-4 w-4" />
            {t('review:inbox.shortcuts')}
            <Kbd>?</Kbd>
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          ref={searchRef}
          className="w-full sm:w-72"
          value={searchText}
          onChange={setSearchText}
          aria-label={t('review:approvals.searchLabel')}
          placeholder={t('review:approvals.searchPlaceholder')}
        />
      </div>

      {list.error ? (
        <ApiErrorState error={list.error} onRetry={() => void list.refetch()} what={t('review:approvals.what')} />
      ) : (
        <ReviewQueueTable
          ref={tableRef}
          mode="company"
          rows={rows}
          tab="submitted"
          loading={list.isLoading}
          sort={sort}
          onSortChange={(next) => writeParams({ sort: next })}
          selected={selected}
          onSelectedChange={setSelected}
          cursorId={cursorId}
          onCursorChange={setCursorId}
          focusTick={focusTick}
          onOpen={open}
          leavingIds={leaving}
          hasMore={list.hasNextPage}
          loadingMore={list.isFetchingNextPage}
          onLoadMore={() => void list.fetchNextPage()}
          emptyState={emptyState}
        />
      )}

      <BulkSelectionBar
        selectedCount={selected.size}
        approvableCount={selectedRows.length}
        onApprove={() => setBulkRows(selectedRows)}
        onClear={() => setSelected(new Set())}
      />
      {bulkRows ? <BulkApproveFlow rows={bulkRows} onClose={() => setBulkRows(null)} onApproved={approved} /> : null}
      <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} scope="inbox" />
    </PageContainer>
  );
}
