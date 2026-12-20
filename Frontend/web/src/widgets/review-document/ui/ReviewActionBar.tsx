import { Check, ChevronLeft, ChevronRight, Pencil, Undo2 } from 'lucide-react';

import { useReviewTranslation } from '../../../shared/i18n/index.js';
import { Button, Kbd } from '../../../shared/ui/index.js';

export interface ReviewActionBarProps {
  /** Hidden entirely when the server offers no approval (`capabilities.canApprove`). */
  canApprove: boolean;
  /** Why Approve is off even though it is offered (a blocking validation); shown under the button. */
  approveBlockedReason: string | null;
  canReject: boolean;
  /** `reviewer` when the server lets the caller correct the document; null hides Edit. */
  canEdit: boolean;
  /** Edit is offered but this document type has no editor yet: shown off, saying where to edit. */
  editUnavailableReason: string | null;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
  onEdit: () => void;
}

/**
 * The decision card (T-1102 D6, restyled T-4015 D2): Approve (the one primary action), Return and
 * Edit with their keys. Approve is disabled, with the reason beneath it, while the document has
 * blocking problems. Which actions exist at all is the server's call (`capabilities`); with none,
 * the card says the document is read only.
 */
export function ReviewActionBar({
  canApprove,
  approveBlockedReason,
  canReject,
  canEdit,
  editUnavailableReason,
  busy,
  onApprove,
  onReject,
  onEdit,
}: ReviewActionBarProps) {
  const { t } = useReviewTranslation();
  const any = canApprove || canReject || canEdit;
  return (
    <section aria-label={t('review:reviewScreen.region.decision')} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 shadow-card">
      <h2 className="text-md font-semibold text-text">{t('review:reviewScreen.region.decision')}</h2>
      {any ? (
        <div className="flex flex-col gap-2">
          {canApprove ? (
            <Button type="button" className="w-full justify-center" disabled={busy || approveBlockedReason !== null} onClick={onApprove} aria-describedby={approveBlockedReason ? 'approve-blocked' : undefined}>
              <Check aria-hidden="true" className="h-4 w-4" />
              {t('review:reviewScreen.action.approve')}
              <Kbd className="ml-1.5 hidden sm:inline-flex">{t('review:shortcuts.key.a')}</Kbd>
            </Button>
          ) : null}
          {canReject ? (
            <Button type="button" variant="outline" className="w-full justify-center" disabled={busy} onClick={onReject}>
              <Undo2 aria-hidden="true" className="h-4 w-4" />
              {t('review:reviewScreen.action.reject')}
              <Kbd className="ml-1.5 hidden sm:inline-flex">{t('review:shortcuts.key.r')}</Kbd>
            </Button>
          ) : null}
          {canEdit ? (
            <Button type="button" variant="outline" className="w-full justify-center" disabled={busy || editUnavailableReason !== null} title={editUnavailableReason ?? undefined} onClick={onEdit}>
              <Pencil aria-hidden="true" className="h-4 w-4" />
              {t('review:reviewScreen.action.edit')}
              <Kbd className="ml-1.5 hidden sm:inline-flex">{t('review:shortcuts.key.e')}</Kbd>
            </Button>
          ) : null}
          {approveBlockedReason ? (
            <p id="approve-blocked" className="text-sm text-danger">
              {approveBlockedReason}
            </p>
          ) : editUnavailableReason ? (
            <p className="text-sm text-text-muted">{editUnavailableReason}</p>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-text-muted">{t('review:reviewScreen.readOnly')}</p>
      )}
    </section>
  );
}

export interface ReviewNavigatorProps {
  busy: boolean;
  /** Position in the list's current order, e.g. 3 of 40 loaded. Null when the screen was opened directly. */
  position: { index: number; total: number; hasMore: boolean } | null;
  onPrevious: (() => void) | null;
  onNext: (() => void) | null;
}

/** Previous and next document in the list's order, with the `k` and `j` hints, for the page header. */
export function ReviewNavigator({ busy, position, onPrevious, onNext }: ReviewNavigatorProps) {
  const { t } = useReviewTranslation();
  return (
    <div className="flex items-center gap-1">
      {position ? (
        <span className="mr-1 text-sm tabular-nums text-text-muted" aria-live="polite">
          {t(position.hasMore ? 'review:reviewScreen.position.more' : 'review:reviewScreen.position.of', { index: position.index + 1, total: position.total })}
        </span>
      ) : null}
      <Button type="button" variant="outline" size="sm" disabled={!onPrevious || busy} onClick={() => onPrevious?.()} aria-label={t('review:reviewScreen.action.previous')}>
        <ChevronLeft aria-hidden="true" className="h-4 w-4" />
        <Kbd className="hidden sm:inline-flex">{t('review:shortcuts.key.k')}</Kbd>
      </Button>
      <Button type="button" variant="outline" size="sm" disabled={!onNext || busy} onClick={() => onNext?.()} aria-label={t('review:reviewScreen.action.next')}>
        <ChevronRight aria-hidden="true" className="h-4 w-4" />
        <Kbd className="hidden sm:inline-flex">{t('review:shortcuts.key.j')}</Kbd>
      </Button>
    </div>
  );
}
