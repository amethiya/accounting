import type { ReviewItemSummaryView } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { Eye, MessageSquare, Pencil, Send } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { useRequestSide } from '../../entities/client-request/index.js';
import {
  ReviewActorName,
  ReviewStateBadge,
  SUBMISSION_TAB_STATES,
  reviewDocumentRoute,
  useReturnNote,
  useReviewItemCount,
  useReviewItems,
} from '../../entities/review-item/index.js';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue.js';
import { useKeyboardShortcuts } from '../../shared/hooks/useKeyboardShortcuts.js';
import { enumLabel, useReviewTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { formatRelative } from '../../shared/lib/relativeTime.js';
import { Alert, ApiErrorState, Button, DataTable, EmptyState, PageContainer, PageHeader, SearchInput, SegmentedControl, StatusChip } from '../../shared/ui/index.js';
import { ReviewComments } from '../../widgets/review-comments/index.js';
import { ReviewDiff } from '../../widgets/review-diff/index.js';
import { ReviewTimeline } from '../../widgets/review-timeline/index.js';
import { SubmissionQuickView } from '../../widgets/submission-quick-view/index.js';

type Tab = keyof typeof SUBMISSION_TAB_STATES;
const TABS: readonly Tab[] = ['returned', 'submitted', 'posted', 'all'];
const SEARCH_MIN = 2;

/** Who has the document: the accounting firm by name, or the company's own approvers (Q-REV-06 A). */
function ReviewerCell({ item }: { item: ReviewItemSummaryView }) {
  const { t } = useReviewTranslation();
  if (item.reviewer.kind === 'firm') {
    return (
      <span className="block max-w-[12rem] truncate whitespace-nowrap">
        <ReviewActorName actor={{ kind: 'firm', id: item.reviewer.id, name: item.reviewer.name }} />
      </span>
    );
  }
  return <span className="block max-w-[12rem] truncate whitespace-nowrap text-text">{t('review:submissions.reviewer.approvers')}</span>;
}

/** The document's name as a link to it, with its number and, when returned, the reviewer's note. */
function DescriptionCell({ item }: { item: ReviewItemSummaryView }) {
  const { t } = useReviewTranslation();
  const returned = item.state === 'returned';
  const note = useReturnNote(item.id, returned);
  const route = reviewDocumentRoute(item.documentType, item.documentId);
  const name = item.documentNumber ?? item.description ?? enumLabel(t, 'reviewDocumentType', item.documentType as never);
  const number = item.documentNumber ?? item.voucher?.number ?? null;
  const side = useRequestSide();
  return (
    <div className="max-w-[20rem] min-w-0">
      {route ? (
        <Link
          to={route}
          onClick={(e) => e.stopPropagation()}
          aria-label={t('review:submissions.table.open', { name })}
          className="block truncate font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {item.description ?? number ?? name}
        </Link>
      ) : (
        <div className="truncate font-medium text-text">{item.description ?? number ?? name}</div>
      )}
      {number && item.description ? <div className="truncate text-xs text-text-muted">{number}</div> : null}
      {item.reviewerEdited ? (
        <StatusChip tone="info" dot={false} className="mt-1">
          <Pencil aria-hidden="true" className="h-3 w-3" />
          {side === 'practice' ? t('review:submissions.editedByReviewer') : t('review:submissions.changedByAccountant')}
        </StatusChip>
      ) : null}
      {returned ? (
        <div className="mt-0.5 truncate text-xs text-warning">{note ? t('review:submissions.returnedNote', { note }) : t('review:submissions.returnedNoNote')}</div>
      ) : null}
    </div>
  );
}

/**
 * `/submissions` (T-1103 D1): what the signed-in user sent for review and where each document is.
 * The client sees status, never the practice's queue or its staff (people arrive already shaped by
 * the server, Q-REV-06 A). The tab and search live in the URL.
 */
export function SubmissionsPage() {
  const { t, i18n } = useReviewTranslation();
  const [params, setParams] = useSearchParams();
  const searchRef = useRef<HTMLInputElement>(null);

  const returnedCount = useReviewItemCount({ mine: 'submitted', state: ['returned'] });
  const waitingCount = useReviewItemCount({ mine: 'submitted', state: ['submitted'] });

  // The default tab is "Needs my action" when something is waiting for the user, otherwise "All".
  const tabParam = TABS.find((x) => x === params.get('tab'));
  const resolved: Tab | null = tabParam ?? (returnedCount.count === null && !returnedCount.isError ? null : (returnedCount.count ?? 0) > 0 ? 'returned' : 'all');
  const tab: Tab = resolved ?? 'all';

  const [searchText, setSearchText] = useState(params.get('q') ?? '');
  const debounced = useDebouncedValue(searchText.trim(), 300);
  const search = debounced.length >= SEARCH_MIN ? debounced : '';
  useEffect(() => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (search) next.set('q', search);
        else next.delete('q');
        return next;
      },
      { replace: true },
    );
  }, [search, setParams]);

  const state = SUBMISSION_TAB_STATES[tab];
  const list = useReviewItems({ mine: 'submitted', ...(state ? { state } : {}), ...(search ? { search } : {}), sort: 'stateChangedAt:desc' }, resolved !== null);
  const rows = list.rows;

  useKeyboardShortcuts({ '/': () => searchRef.current?.focus() });

  const options = useMemo(
    () => [
      { value: 'returned', label: returnedCount.count !== null ? t('review:submissions.tab.returnedCount', { count: returnedCount.count }) : t('review:submissions.tab.returned') },
      { value: 'submitted', label: waitingCount.count !== null ? t('review:submissions.tab.submittedCount', { count: waitingCount.count }) : t('review:submissions.tab.submitted') },
      { value: 'posted', label: t('review:submissions.tab.posted') },
      { value: 'all', label: t('review:submissions.tab.all') },
    ],
    [returnedCount.count, waitingCount.count, t],
  );

  const loading = resolved === null || list.isLoading;
  const emptyKey = search ? 'filtered' : tab === 'all' ? 'all' : tab;
  const empty = (
    <EmptyState
      title={emptyKey === 'all' ? t('review:submissions.empty.all') : t(`review:submissions.empty.${emptyKey}`)}
      {...(emptyKey !== 'all' && emptyKey !== 'filtered' ? { description: t(`review:submissions.empty.${emptyKey}Hint`) } : {})}
    />
  );

  const navigate = useNavigate();
  const [quickView, setQuickView] = useState<ReviewItemSummaryView | null>(null);

  // Space on a focused row opens the quick view; Enter (and a click) still opens the document. Rows render in `rows` order.
  const onTableKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (event.key !== ' ' || target.tagName !== 'TR' || target.parentElement?.tagName !== 'TBODY') return;
    const row = rows[Array.prototype.indexOf.call(target.parentElement.children, target)];
    if (!row) return;
    event.preventDefault();
    event.stopPropagation();
    setQuickView(row);
  };
  const columns = useMemo<ColumnDef<ReviewItemSummaryView, unknown>[]>(
    () => [
      { id: 'description', header: t('review:submissions.table.description'), meta: { mobile: 'title' }, cell: ({ row }) => <DescriptionCell item={row.original} /> },
      {
        id: 'type',
        header: t('review:submissions.table.type'),
        meta: { mobile: 'subtitle' },
        cell: ({ row }) => <span className="whitespace-nowrap">{enumLabel(t, 'reviewDocumentType', row.original.documentType as never)}</span>,
      },
      { id: 'date', header: t('review:submissions.table.date'), meta: { kind: 'date', mobile: 'detail' }, cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.documentDate)}</span> },
      { id: 'amount', header: t('review:submissions.table.amount'), meta: { kind: 'money', mobile: 'detail' }, cell: ({ row }) => formatMoney(row.original.amount) },
      { id: 'status', header: t('review:submissions.table.status'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => <ReviewStateBadge state={row.original.state} /> },
      { id: 'reviewer', header: t('review:submissions.table.reviewer'), meta: { mobile: 'detail' }, cell: ({ row }) => <ReviewerCell item={row.original} /> },
      {
        id: 'updated',
        header: t('review:submissions.table.updated'),
        meta: { kind: 'date', mobile: 'detail' },
        cell: ({ row }) => (
          <span className="tabular-nums text-text-muted" title={formatDateTime(row.original.stateChangedAt)}>
            {formatRelative(row.original.stateChangedAt, i18n.language)}
          </span>
        ),
      },
      {
        id: 'comments',
        header: t('review:submissions.table.comments'),
        meta: { mobile: 'hidden', hideable: false },
        cell: ({ row }) =>
          row.original.commentCount > 0 ? (
            <span className="inline-flex items-center gap-1 text-xs tabular-nums text-text-muted">
              <MessageSquare aria-hidden="true" className="h-3.5 w-3.5" />
              {row.original.commentCount}
              <span className="sr-only">{t('review:submissions.table.commentCount', { count: row.original.commentCount })}</span>
            </span>
          ) : null,
      },
      {
        id: 'quickView',
        header: t('review:submissions.quickViewOpen'),
        meta: { mobile: 'detail', hideable: false },
        cell: ({ row }) => {
          const name = row.original.documentNumber ?? row.original.description ?? enumLabel(t, 'reviewDocumentType', row.original.documentType as never);
          return (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={t('review:submissions.quickViewOpenFor', { name })}
              title={t('review:submissions.quickViewOpen')}
              onClick={(e) => {
                e.stopPropagation();
                setQuickView(row.original);
              }}
              onKeyDown={(e) => e.stopPropagation()}
            >
              <Eye aria-hidden="true" className="h-4 w-4" />
            </Button>
          );
        },
      },
    ],
    [t, i18n.language],
  );

  return (
    <PageContainer width="wide">
      <PageHeader title={t('review:submissions.title')} description={t('review:submissions.description')} icon={Send} />
      {(returnedCount.count ?? 0) > 0 ? (
        <Alert
          tone="warning"
          title={t('review:submissions.returnedBanner', { count: returnedCount.count ?? 0 })}
          description={
            tab === 'returned' ? (
              t('review:submissions.returnedBannerHint')
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-1"
                onClick={() =>
                  setParams(
                    (prev) => {
                      const next = new URLSearchParams(prev);
                      next.set('tab', 'returned');
                      return next;
                    },
                    { replace: false },
                  )
                }
              >
                {t('review:submissions.showReturned')}
              </Button>
            )
          }
        />
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          aria-label={t('review:submissions.tab.label')}
          options={options}
          value={tab}
          onValueChange={(value) =>
            setParams(
              (prev) => {
                const next = new URLSearchParams(prev);
                next.set('tab', value);
                return next;
              },
              { replace: false },
            )
          }
        />
        <SearchInput
          ref={searchRef}
          className="w-full sm:w-72"
          value={searchText}
          onChange={setSearchText}
          aria-label={t('review:submissions.searchLabel')}
          placeholder={t('review:submissions.searchPlaceholder')}
        />
      </div>

      {list.error ? (
        <ApiErrorState error={list.error} onRetry={() => void list.refetch()} what={t('review:submissions.what')} />
      ) : (
        <div className="flex flex-col gap-2">
          <div className="rounded-lg border border-border bg-surface shadow-card" onKeyDownCapture={onTableKeyDownCapture}>
            <DataTable
              tableId="review.submissions"
              columnChooser
              density="compact"
              columns={columns}
              data={rows}
              loading={loading}
              sort={null}
              onSortChange={() => undefined}
              getRowId={(row) => row.id}
              onRowClick={(row) => {
                const route = reviewDocumentRoute(row.documentType, row.documentId);
                if (route) void navigate(route);
              }}
              emptyState={empty}
            />
          </div>
          {!loading && rows.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-text-muted">
              <span aria-live="polite">{t('review:submissions.table.loaded', { count: rows.length })}</span>
              {list.hasNextPage ? (
                <Button type="button" variant="outline" size="sm" loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                  {t('review:submissions.table.loadMore')}
                </Button>
              ) : (
                <span>{t('review:submissions.table.end')}</span>
              )}
            </div>
          ) : null}
        </div>
      )}
      <SubmissionQuickView
        item={quickView}
        onClose={() => setQuickView(null)}
        renderDiff={(before, after) => <ReviewDiff before={before} after={after} documentType={quickView?.documentType} />}
        renderTimeline={(itemId) => <ReviewTimeline itemId={itemId} renderDiff={(before, after) => <ReviewDiff before={before} after={after} documentType={quickView?.documentType} />} />}
        renderComments={(itemId) => <ReviewComments itemId={itemId} capabilities={{ canComment: false, canCommentInternal: false }} />}
      />
    </PageContainer>
  );
}
