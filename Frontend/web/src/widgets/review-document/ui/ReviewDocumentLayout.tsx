import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

import { useReviewTranslation } from '../../../shared/i18n/index.js';

export interface ReviewDocumentLayoutProps {
  /** Centre: what the client entered (the snapshot). */
  document: ReactNode;
  /** Right rail, first: the decision (approve, return, edit). */
  decision?: ReactNode;
  /** Right rail, second: what an approval will post, and the validation. */
  willPost: ReactNode;
  /** Right rail, third: status, timeline and comments. */
  panel: ReactNode;
  /** Optional extra under the document (T-1412: the source files of a purchase bill). Absent for every other type. */
  aside?: ReactNode;
  /** Bumped by the page when the comments should come into view (the `c` shortcut). */
  showPanelSignal?: number | undefined;
}

function RegionCard({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-4 shadow-card">
      <h2 className="text-md font-semibold text-text">{label}</h2>
      {children}
    </section>
  );
}

/**
 * The review screen's regions (T-1102 D5, restyled T-4015 D2). At 1280 px and up the document
 * snapshot fills the centre and a right rail stacks the decision, "Will post", then the status,
 * timeline and comments. Below that everything stacks in the same reading order: snapshot,
 * decision, will-post, timeline, comments. Nothing hides behind a tab, so everything needed to
 * decide is one scroll away.
 */
export function ReviewDocumentLayout({ document, decision = null, willPost, panel, aside = null, showPanelSignal = 0 }: ReviewDocumentLayoutProps) {
  const { t } = useReviewTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (showPanelSignal > 0) panelRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [showPanelSignal]);

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(22rem,26rem)]">
      <RegionCard label={t('review:reviewScreen.region.document')}>
        {document}
        {aside}
      </RegionCard>
      <div className="flex min-w-0 flex-col gap-4">
        {decision}
        <RegionCard label={t('review:reviewScreen.region.willPost')}>{willPost}</RegionCard>
        <div ref={panelRef} className="flex min-w-0 flex-col">
          {panel}
        </div>
      </div>
    </div>
  );
}
