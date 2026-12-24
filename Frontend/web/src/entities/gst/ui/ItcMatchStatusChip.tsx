import type { ItcMatchStatus } from '@books/shared';
import { UserCheck } from 'lucide-react';

import { enumLabel } from '../../../shared/i18n/enums.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipTone } from '../../../shared/ui/index.js';

const TONE: Record<ItcMatchStatus, StatusChipTone> = {
  matched: 'success',
  matched_manual: 'success',
  mismatch: 'warning',
  probable: 'info',
  books_only: 'danger',
  portal_only: 'warning',
  ignored: 'neutral',
};

/** One status of the ITC match (T-1913 D5). Colour is never the only signal: the label is always there, and a manual match carries a person icon. */
export function ItcMatchStatusChip({ status }: { status: ItcMatchStatus }) {
  const { t } = useGstTranslation();
  return (
    <StatusChip tone={TONE[status]}>
      {status === 'matched_manual' ? <UserCheck aria-hidden="true" className="size-3" /> : null}
      {enumLabel(t, 'itcMatchStatus', status)}
    </StatusChip>
  );
}
