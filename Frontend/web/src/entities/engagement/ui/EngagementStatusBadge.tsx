import type { EngagementStatus } from '@books/shared';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import { StatusChip } from '../../../shared/ui/index.js';

export interface EngagementStatusBadgeProps {
  status: EngagementStatus;
  className?: string;
}

/** Active / Ended / Revoked as a status chip (dot plus label, so the state never rests on colour alone). */
export function EngagementStatusBadge({ status, className }: EngagementStatusBadgeProps) {
  const { t } = useAppTranslation('practice');
  return (
    <StatusChip tone={statusTone('engagement', status)} {...(className ? { className } : {})}>
      {t(`engagementStatus.${status}`)}
    </StatusChip>
  );
}
