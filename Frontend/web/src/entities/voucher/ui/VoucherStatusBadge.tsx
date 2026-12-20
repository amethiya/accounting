import type { VoucherStatus } from '@books/shared';

import { enumLabel, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import { StatusChip } from '../../../shared/ui/index.js';

/** The voucher lifecycle status as a dot, a word and a tone (design system section 7): draft neutral, posted success, voided danger. */
export function VoucherStatusBadge({ status }: { status: VoucherStatus }) {
  const { t } = useAccountingTranslation();
  return <StatusChip tone={statusTone('voucher', status)}>{enumLabel(t, 'voucherStatus', status)}</StatusChip>;
}
