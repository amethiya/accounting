import type { ReviewEventKind, ReviewEventView, ReviewSnapshot } from '@books/shared';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { ChangesSheet } from './ChangesSheet.js';
import type { ChangesTarget } from './ChangesSheet.js';
import { useReviewComments, useReviewEvents } from '../../../entities/review-item/index.js';
import { enumLabel, useReviewTranslation } from '../../../shared/i18n/index.js';
import { formatDateTime } from '../../../shared/lib/dates.js';
import { ApiErrorState, EmptyState, Skeleton } from '../../../shared/ui/index.js';

export interface ReviewTimelineProps {
  itemId: string;
  /** Draws a before and after (the diff widget, supplied by the page: widgets do not import each other). */
  renderDiff: (before: ReviewSnapshot | null, after: ReviewSnapshot | null) => ReactNode;
}

const LINK_CLASS =
  'self-start rounded-sm text-sm font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const DOT: Record<ReviewEventKind, string> = {
  submitted: 'bg-info',
  withdrawn: 'bg-text-subtle',
  review_started: 'bg-info',
  author_edited: 'bg-text-subtle',
  reviewer_edited: 'bg-warning',
  returned: 'bg-warning',
  level_approved: 'bg-success',
  approved: 'bg-success',
  discarded: 'bg-text-subtle',
  voided: 'bg-danger',
};

/**
 * Every transition of one document, oldest first: who did what and when, the returned comment,
 * and a "View changes" link on a reviewer's edit and on every resubmission (T-1005 D3, Q-REV-05 A).
 * Actors arrive already shaped for the viewer (a firm's staff appear as the firm).
 */
export function ReviewTimeline({ itemId, renderDiff }: ReviewTimelineProps) {
  const { t } = useReviewTranslation();
  const events = useReviewEvents(itemId);
  const comments = useReviewComments(itemId);
  const [target, setTarget] = useState<ChangesTarget | null>(null);

  const rows = events.data ?? [];
  const commentBody = useMemo(() => new Map((comments.data ?? []).map((c) => [c.id, c.body])), [comments.data]);

  // For a resubmission the baseline is the previous submission (what the reviewer was first given).
  function baselineFor(index: number): number | null {
    for (let i = index - 1; i >= 0; i--) {
      const e = rows[i];
      if (e && e.kind === 'submitted' && e.hasSnapshot) return e.seq;
    }
    return null;
  }

  function changesTarget(event: ReviewEventView, index: number): ChangesTarget | null {
    if (!event.hasSnapshot) return null;
    if (event.kind === 'reviewer_edited') return { event, baselineSeq: null };
    if (event.kind === 'submitted') {
      const baselineSeq = baselineFor(index);
      return baselineSeq === null ? null : { event, baselineSeq };
    }
    return null;
  }

  if (events.error) {
    return <ApiErrorState error={events.error} onRetry={() => void events.refetch()} what={t('review:timeline.what')} />;
  }
  if (!events.data) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }
  if (rows.length === 0) return <EmptyState title={t('review:timeline.empty')} />;

  return (
    <>
      <ol className="flex flex-col" aria-label={t('review:timeline.label')}>
        {rows.map((event, index) => {
          const changes = changesTarget(event, index);
          const body = event.commentId ? commentBody.get(event.commentId) : undefined;
          const number = typeof event.details.voucherNumber === 'string' ? event.details.voucherNumber : null;
          return (
            <li key={event.seq} className="relative flex animate-in fade-in gap-3 pb-4 duration-base ease-enter last:pb-0">
              <span aria-hidden="true" className="relative flex w-3 shrink-0 justify-center">
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${DOT[event.kind]}`} />
                {index < rows.length - 1 ? <span className="absolute left-1/2 top-4 -bottom-4 w-px -translate-x-1/2 bg-border" /> : null}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="text-sm text-text">
                  <span className="sr-only">{enumLabel(t, 'reviewEventKind', event.kind)}: </span>
                  {t(`review:timeline.title.${event.kind}`, { actor: event.actor.name })}
                  {typeof event.details.level === 'number' && typeof event.details.total === 'number' ? (
                    <span className="text-text-muted"> {t('review:timeline.level', { level: event.details.level, total: event.details.total })}</span>
                  ) : null}
                  {number ? <span className="font-medium"> {t('review:timeline.asNumber', { number })}</span> : null}
                </p>
                <p className="text-xs text-text-muted tabular-nums">{formatDateTime(event.at)}</p>
                {body ? (
                  <blockquote className="mt-1 whitespace-pre-wrap break-words rounded-md border-l-2 border-warning bg-warning-subtle px-3 py-2 text-sm text-text">
                    {body}
                  </blockquote>
                ) : null}
                {changes ? (
                  <button type="button" className={LINK_CLASS} onClick={() => setTarget(changes)}>
                    {t('review:timeline.viewChanges')}
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      <ChangesSheet itemId={itemId} target={target} actorName={target?.event.actor.name ?? ''} onClose={() => setTarget(null)} renderDiff={renderDiff} />
    </>
  );
}
