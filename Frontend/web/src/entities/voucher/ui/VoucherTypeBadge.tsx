import type { VoucherType } from '@books/shared';

import { enumLabel, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';

/** The voucher type as a quiet chip without a dot. Colour carries no meaning here; the word does. */
export function VoucherTypeBadge({ type }: { type: VoucherType }) {
  const { t } = useAccountingTranslation();
  return (
    <StatusChip tone="neutral" dot={false}>
      {enumLabel(t, 'voucherType', type)}
    </StatusChip>
  );
}
