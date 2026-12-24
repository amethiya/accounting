import type { ReviewItemSummaryView, ReviewStatusView } from '@books/shared';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { ApprovalSteps } from './ApprovalSteps.js';
import { ReviewActorName, ReviewStateBadge, useReviewComments, useReviewerName } from '../../../entities/review-item/index.js';
import { RaiseRequestAction, raiseLinkLabel } from '../../../features/raise-client-request/index.js';
import { useReviewTranslation } from '../../../shared/i18n/index.js';
import { formatDateTime } from '../../../shared/lib/dates.js';
import { Alert, MoreActions, SegmentedControl, StatusChip } from '../../../shared/ui/index.js';

export interface ReviewPanelProps {
  status: ReviewStatusView & { item: ReviewItemSummaryView };
  /** The Timeline tab's content (the timeline widget, composed by the page: widgets do not import each other). */
  timeline: ReactNode;
  /** The Comments tab's content. */
  comments: ReactNode;
  /**
   * Bumped by the page (the review screen's `c` shortcut, T-1102 D7): switches to the Comments tab
   * and puts the cursor in the new-comment box.
   */
  focusCommentsSignal?: number | undefined;
  /**
   * `tabs` (default, the narrow column of a document page) or `stacked`: timeline and comments both
   * visible one under the other (the review screens, T-4015 D2).
   */
  layout?: 'tabs' | 'stacked';
  /** Offer "Ask the client / my accountant about this" in the panel's More menu (T-1812 D4b). The voucher page offers its own, so it passes false. */
  ask?: boolean;
}

type PanelTab = 'timeline' | 'comments';

/**
 * Where a document stands in review (T-1005 D2): a status header that crossfades when the state
 * changes, the returned banner with the reviewer's comment, and the Timeline and Comments tabs.
 * The action buttons live in `ReviewActions` so a page can place them in its action bar.
 */
export function ReviewPanel({ status, timeline, comments: commentsTab, focusCommentsSignal = 0, layout = 'tabs', ask = true }: ReviewPanelProps) {
  const { t } = useReviewTranslation();
  const [tab, setTab] = useState<PanelTab>('timeline');
  const names = useReviewerName();
  useEffect(() => {
    if (focusCommentsSignal === 0) return;
    if (layout === 'tabs') setTab('comments');
    // The box exists once the tab has rendered (and the comments have loaded): look again for a few frames.
    let handle = 0;
    let attempts = 0;
    const tryFocus = () => {
      const box = document.querySelector<HTMLElement>('[data-review-comment-input]');
      if (box) box.focus();
      else if (attempts++ < 30) handle = requestAnimationFrame(tryFocus);
    };
    handle = requestAnimationFrame(tryFocus);
    return () => cancelAnimationFrame(handle);
  }, [focusCommentsSignal, layout]);
  const { item } = status;
  const comments = useReviewComments(item.state === 'returned' ? item.id : null);
  const rejection = [...(comments.data ?? [])].reverse().find((c) => c.kind === 'rejection');
  const reviewer = names.ofReviewer(item.reviewer);
  const count = item.commentCount + (item.internalCommentCount ?? 0);

  return (
    <section aria-label={t('review:panel.label')} className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4 shadow-card">
      <div key={item.state} className="flex animate-in fade-in flex-col gap-2 duration-base ease-enter">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text">{t('review:panel.title')}</h2>
          <div className="flex items-center gap-2">
            <ReviewStateBadge state={item.state} />
            {ask ? (
              <MoreActions label={t('review:panel.more')}>
                <RaiseRequestAction
                  variant="menu"
                  link={{
                    type: item.documentType,
                    id: item.documentId,
                    label: raiseLinkLabel({ number: item.documentNumber, party: item.counterpartyName, amount: item.amount, fallback: item.documentType }),
                  }}
                />
              </MoreActions>
            ) : null}
          </div>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-text-muted">{t('review:panel.reviewer')}</dt>
          <dd className="text-text">{reviewer}</dd>
          {item.submittedAt ? (
            <>
              <dt className="text-text-muted">{t('review:panel.submittedAt')}</dt>
              <dd className="tabular-nums text-text">
                {formatDateTime(item.submittedAt)}
                {item.submittedBy ? (
                  <>
                    {' · '}
                    <ReviewActorName actor={item.submittedBy} />
                  </>
                ) : null}
              </dd>
            </>
          ) : null}
          {item.reviewStartedAt && item.state === 'submitted' ? (
            <>
              <dt className="text-text-muted">{t('review:panel.reviewStartedAt')}</dt>
              <dd className="tabular-nums text-text">{formatDateTime(item.reviewStartedAt)}</dd>
            </>
          ) : null}
          {item.decidedAt ? (
            <>
              <dt className="text-text-muted">{t('review:panel.decidedAt')}</dt>
              <dd className="tabular-nums text-text">
                {formatDateTime(item.decidedAt)}
                {item.decidedBy ? (
                  <>
                    {' · '}
                    <ReviewActorName actor={item.decidedBy} />
                  </>
                ) : null}
              </dd>
            </>
          ) : null}
        </dl>
        {item.state === 'submitted' ? (
          <p className="text-sm text-text-muted">
            {item.reviewStartedAt ? t('review:panel.beingReviewed', { reviewer }) : t('review:panel.waiting', { reviewer })}
          </p>
        ) : null}
        {item.approval ? <ApprovalSteps approval={item.approval} waiting={item.state === 'submitted'} /> : null}
        {item.routeFallback ? <Alert tone="info" title={t('review:panel.fallback')} /> : null}
        {item.state === 'returned' ? (
          <Alert
            tone="warning"
            title={t('review:panel.returnedBy', { reviewer: item.decidedBy?.name ?? reviewer })}
            description={
              rejection ? <span className="whitespace-pre-wrap break-words text-text">{rejection.body}</span> : t('review:panel.returnedHint')
            }
          />
        ) : null}
        {item.state === 'posted' && item.voucher?.number ? (
          <Alert tone="success" title={t('review:panel.postedAs', { number: item.voucher.number })} />
        ) : null}
      </div>

      {layout === 'stacked' ? (
        <>
          <section aria-label={t('review:panel.tab.timeline')} className="flex flex-col gap-3 border-t border-border pt-4">
            <h3 className="text-sm font-semibold text-text">{t('review:panel.tab.timeline')}</h3>
            {timeline}
          </section>
          <section aria-label={t('review:panel.tab.comments')} className="flex flex-col gap-3 border-t border-border pt-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-text">
              {t('review:panel.tab.comments')}
              {count > 0 ? <StatusChip tone="neutral" dot={false}>{count}</StatusChip> : null}
            </h3>
            {commentsTab}
          </section>
        </>
      ) : (
      <>
      <SegmentedControl
        aria-label={t('review:panel.tabs')}
        options={[
          { value: 'timeline', label: t('review:panel.tab.timeline') },
          { value: 'comments', label: count > 0 ? t('review:panel.tab.commentsCount', { total: count }) : t('review:panel.tab.comments') },
        ]}
        value={tab}
        onValueChange={(v) => setTab(v === 'comments' ? 'comments' : 'timeline')}
        className="self-start"
      />
      {tab === 'timeline' ? timeline : commentsTab}
      </>
      )}
    </section>
  );
}
