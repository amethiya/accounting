import type { GstReturnStatus } from '@books/shared';

import { enumLabel } from '../../../shared/i18n/enums.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipTone } from '../../../shared/ui/index.js';

const TONE: Record<GstReturnStatus, StatusChipTone> = { open: 'neutral', prepared: 'info', filed: 'success' };

/** Open / Prepared / Filed (T-1914 D4). The label is always there, so colour is never the only signal. */
export function GstReturnStatusChip({ status, size = 'sm' }: { status: GstReturnStatus; size?: 'sm' | 'md' }) {
  const { t } = useGstTranslation();
  return (
    <StatusChip tone={TONE[status]} size={size}>
      {enumLabel(t, 'gstReturnStatus', status)}
    </StatusChip>
  );
}
