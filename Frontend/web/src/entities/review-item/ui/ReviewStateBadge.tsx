import type { ReviewState } from '@books/shared';

import { enumLabel, useReviewTranslation } from '../../../shared/i18n/index.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipSize } from '../../../shared/ui/index.js';

/** Where a document is in review, as a status chip (tone from the shared table, plus the word: never colour alone). */
export function ReviewStateBadge({ state, size }: { state: ReviewState; size?: StatusChipSize }) {
  const { t } = useReviewTranslation();
  return (
    <StatusChip tone={statusTone('review', state)} {...(size ? { size } : {})}>
      {enumLabel(t, 'reviewState', state)}
    </StatusChip>
  );
}
