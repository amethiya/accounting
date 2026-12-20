import { CheckCheck, X } from 'lucide-react';

import { BULK_SELECTION_CAP } from '../../../entities/review-queue/index.js';
import { useReviewTranslation } from '../../../shared/i18n/index.js';
import { Button } from '../../../shared/ui/index.js';

export interface BulkSelectionBarProps {
  selectedCount: number;
  /** How many of the selected rows can actually be bulk approved. */
  approvableCount: number;
  onApprove: () => void;
  onClear: () => void;
}

/**
 * The sticky selection bar (T-4011 D3 pattern): appears at the foot of the viewport while rows are
 * selected, says how many, and carries the one bulk action. Hidden at zero.
 */
export function BulkSelectionBar({ selectedCount, approvableCount, onApprove, onClear }: BulkSelectionBarProps) {
  const { t } = useReviewTranslation();
  if (selectedCount === 0) return null;
  return (
    <div
      role="status"
      className="sticky bottom-4 z-20 mx-auto flex w-full max-w-2xl flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface-elevated px-4 py-3 shadow-lg animate-in fade-in duration-base ease-enter"
    >
      <span className="text-sm font-medium text-text">
        {selectedCount >= BULK_SELECTION_CAP
          ? t('review:inbox.bulk.selectedCap', { count: selectedCount, max: BULK_SELECTION_CAP })
          : t('review:inbox.bulk.selected', { count: selectedCount })}
      </span>
      <div className="flex items-center gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onClear}>
          <X aria-hidden="true" className="h-4 w-4" />
          {t('review:inbox.bulk.clear')}
        </Button>
        <Button type="button" size="sm" disabled={approvableCount === 0} onClick={onApprove}>
          <CheckCheck aria-hidden="true" className="h-4 w-4" />
          {t('review:inbox.bulk.approve')}
        </Button>
      </div>
    </div>
  );
}
