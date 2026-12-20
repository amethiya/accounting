import type { ReviewItemSummaryView, ReviewSnapshot } from '@books/shared';
import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import {
  ReviewStateBadge,
  reviewDocumentRoute,
  useReviewComments,
  useReviewEventSnapshots,
  useReviewEvents,
} from '../../../entities/review-item/index.js';
import { enumLabel, useReviewTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import {
  ApiErrorState,
  Button,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Skeleton,
} from '../../../shared/ui/index.js';

export interface SubmissionQuickViewProps {
  /** The submission to show; null keeps the sheet closed. */
  item: ReviewItemSummaryView | null;
  onClose: () => void;
  /** Draws a before and after (the diff widget, supplied by the page: widgets do not import each other). */
  renderDiff: (before: ReviewSnapshot | null, after: ReviewSnapshot | null) => ReactNode;
  /** The timeline of one item (supplied by the page). */
  renderTimeline: (itemId: string) => ReactNode;
  /** The shared comments of one item, read only (supplied by the page). */
  renderComments: (itemId: string) => ReactNode;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-text">{title}</h3>
      {children}
    </section>
  );
}

/** What the reviewer changed: the latest `reviewer_edited` event's snapshots through the existing diff (T-1814 D6). */
function WhatChanged({ itemId, renderDiff }: { itemId: string; renderDiff: SubmissionQuickViewProps['renderDiff'] }) {
  const { t } = useReviewTranslation();
  const events = useReviewEvents(itemId);
  const latestEdit = useMemo(() => {
    const edits = (events.data ?? []).filter((e) => e.kind === 'reviewer_edited' && e.hasSnapshot);
    return edits[edits.length - 1] ?? null;
  }, [events.data]);
  const snapshots = useReviewEventSnapshots(itemId, latestEdit?.seq ?? null);

  const error = events.error ?? snapshots.error;
  if (error) {
    return <ApiErrorState error={error} onRetry={() => void Promise.all([events.refetch(), snapshots.refetch()])} what={t('review:quickView.what')} />;
  }
  if (events.isLoading || (latestEdit && snapshots.isLoading)) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (!latestEdit) return <p className="text-sm text-text-muted">{t('review:quickView.noEdits')}</p>;
  return <>{renderDiff(snapshots.data?.beforeSnapshot ?? null, snapshots.data?.snapshot ?? null)}</>;
}

/** The latest note the accountant returned the document with, in full. */
function ReturnedNote({ itemId }: { itemId: string }) {
  const { t } = useReviewTranslation();
  const comments = useReviewComments(itemId);
  const rejections = (comments.data ?? []).filter((c) => c.kind === 'rejection');
  const last = rejections[rejections.length - 1];
  if (!last) return null;
  return (
    <Section title={t('review:quickView.returnedNote')}>
      <blockquote className="whitespace-pre-wrap break-words rounded-md border-l-2 border-warning bg-warning-subtle px-3 py-2 text-sm text-text">{last.body}</blockquote>
    </Section>
  );
}

/**
 * My submissions quick view (T-1814 D6): the header of the submission, the latest returned note, what the accountant
 * changed, the timeline and the shared comments, in a right Sheet (full-screen below md), without leaving the list.
 */
export function SubmissionQuickView({ item, onClose, renderDiff, renderTimeline, renderComments }: SubmissionQuickViewProps) {
  const { t } = useReviewTranslation();
  const route = item ? reviewDocumentRoute(item.documentType, item.documentId) : null;
  return (
    <Sheet open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right">
        {item ? (
          <>
            <SheetHeader>
              <SheetTitle>{item.documentNumber ?? item.voucher?.number ?? item.description ?? enumLabel(t, 'reviewDocumentType', item.documentType as never)}</SheetTitle>
              <SheetDescription asChild>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>{enumLabel(t, 'reviewDocumentType', item.documentType as never)}</span>
                  <ReviewStateBadge state={item.state} />
                  <span className="tabular-nums font-medium text-text">{formatMoney(item.amount)}</span>
                </div>
              </SheetDescription>
            </SheetHeader>
            <SheetBody className="flex flex-col gap-6">
              {item.state === 'returned' ? <ReturnedNote itemId={item.id} /> : null}
              <Section title={t('review:quickView.whatChanged')}>
                <WhatChanged itemId={item.id} renderDiff={renderDiff} />
              </Section>
              <Section title={t('review:quickView.timeline')}>{renderTimeline(item.id)}</Section>
              <Section title={t('review:quickView.comments')}>{renderComments(item.id)}</Section>
            </SheetBody>
            <SheetFooter>
              {route ? (
                <Button asChild>
                  <Link to={route}>{t('review:quickView.openDocument')}</Link>
                </Button>
              ) : null}
            </SheetFooter>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
