import type { ReviewEventView, ReviewSnapshot } from '@books/shared';
import type { ReactNode } from 'react';

import { useReviewEventSnapshots } from '../../../entities/review-item/index.js';
import { useReviewTranslation } from '../../../shared/i18n/index.js';
import { ApiErrorState, CardSkeleton, Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle, Skeleton } from '../../../shared/ui/index.js';

export interface ChangesTarget {
  event: ReviewEventView;
  /** The earlier submission this one is compared with; null for a reviewer edit (it carries its own "before"). */
  baselineSeq: number | null;
}

export interface ChangesSheetProps {
  itemId: string;
  target: ChangesTarget | null;
  /** Names the actor as the viewer may see it, for the sheet's subtitle. */
  actorName: string;
  onClose: () => void;
  /** Draws the before and after; the page supplies the diff widget (widgets do not import each other). */
  renderDiff: (before: ReviewSnapshot | null, after: ReviewSnapshot | null) => ReactNode;
}

/**
 * The before and after of one timeline event, in a Sheet (full-screen below md). The snapshots
 * are fetched only when it opens (T-1003 D8). A reviewer edit shows what the reviewer changed;
 * a resubmission shows what changed since the previous submission.
 */
export function ChangesSheet({ itemId, target, actorName, onClose, renderDiff }: ChangesSheetProps) {
  const { t } = useReviewTranslation();
  const isEdit = target?.event.kind === 'reviewer_edited';
  const current = useReviewEventSnapshots(itemId, target?.event.seq ?? null);
  const baseline = useReviewEventSnapshots(itemId, target && !isEdit ? target.baselineSeq : null);

  const loading = current.isLoading || baseline.isLoading;
  const error = current.error ?? baseline.error;
  const before = isEdit ? (current.data?.beforeSnapshot ?? null) : (baseline.data?.snapshot ?? null);
  const after = current.data?.snapshot ?? null;

  return (
    <Sheet open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>{isEdit ? t('review:changes.titleEdit', { actor: actorName }) : t('review:changes.titleResubmit')}</SheetTitle>
          <SheetDescription>{isEdit ? t('review:changes.descriptionEdit') : t('review:changes.descriptionResubmit')}</SheetDescription>
        </SheetHeader>
        <SheetBody>
          {error ? (
            <ApiErrorState error={error} onRetry={() => void Promise.all([current.refetch(), baseline.refetch()])} what={t('review:changes.what')} />
          ) : loading ? (
            <div className="flex flex-col gap-3" aria-busy="true">
              <Skeleton className="h-6 w-40" />
              <CardSkeleton className="h-24" />
            </div>
          ) : (
            renderDiff(before, after)
          )}
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
