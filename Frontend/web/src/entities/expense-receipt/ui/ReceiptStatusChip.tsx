import type { ExpenseReceiptStatus } from '@books/shared';

import { useExpensesTranslation } from '../../../shared/i18n/index.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import { StatusChip } from '../../../shared/ui/index.js';

/** Queued, Reading, Read, Failed or Used: the word plus a tone, never colour alone (T-1512 D2, T-4009 D3). */
export function ReceiptStatusChip({ status, used = false }: { status: ExpenseReceiptStatus; used?: boolean }) {
  const { t } = useExpensesTranslation();
  return <StatusChip tone={statusTone('receipt', used ? 'used' : status)}>{used ? t('expenses:receipts.status.used') : t(`expenses:receipts.status.${status}`)}</StatusChip>;
}
