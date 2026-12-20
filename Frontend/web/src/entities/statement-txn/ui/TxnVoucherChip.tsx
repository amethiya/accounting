import type { StatementTxnResponse } from '@books/shared';
import { Link } from 'react-router-dom';

import { usePermission } from '../../../shared/hooks/usePermission.js';
import { enumLabel, useStatementTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';
import { isTxnPosted } from '../model/txnPosting.js';

const CHIP_BASE = 'inline-flex items-center gap-1 whitespace-nowrap';
const LINK_CLASS =
  'rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring hover:underline underline-offset-2';

/**
 * The voucher a posted row became (T-0807 D5): type badge and number, linking to the voucher page
 * for someone holding `accounting.view` and read-only for everyone else. Renders nothing for an
 * unposted row.
 */
export function TxnVoucherChip({ txn }: { txn: Pick<StatementTxnResponse, 'postedAt' | 'voucher'> }) {
  const { t } = useStatementTranslation();
  const canView = usePermission('accounting.view');
  if (!isTxnPosted(txn)) return null;

  if (!txn.voucher) return null;
  const { id, number, type } = txn.voucher;
  const label = (
    <StatusChip tone="success" dot={false} className={CHIP_BASE}>
      <span>{enumLabel(t, 'voucherType', type)}</span>
      <span className="tabular-nums">{number}</span>
    </StatusChip>
  );
  if (!canView) return label;
  return (
    <Link
      to={`/accounting/vouchers/${id}`}
      onClick={(e) => e.stopPropagation()}
      className={LINK_CLASS}
      aria-label={t('statement:posting.chip.open', { type: enumLabel(t, 'voucherType', type), number })}
    >
      {label}
    </Link>
  );
}
