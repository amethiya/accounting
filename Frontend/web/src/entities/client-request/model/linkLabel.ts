import type { ClientRequestSummaryView } from '@books/shared';

import { enumLabel } from '../../../shared/i18n/index.js';
import type { RequestsT } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';

/** "Sales invoice · INV-0012 · Mehta Traders · ₹1,18,000.00": the linked item as a human line. Money is formatted from the server's decimal string. */
export function requestLinkLabel(t: RequestsT, link: NonNullable<ClientRequestSummaryView['link']>): string {
  const summary = link.summary;
  return [
    link.type === 'voucher' ? t('requests:link.voucher') : enumLabel(t, 'reviewDocumentType', link.type as never),
    summary?.number,
    summary?.counterpartyName,
    summary?.amount ? formatMoney(summary.amount) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}
