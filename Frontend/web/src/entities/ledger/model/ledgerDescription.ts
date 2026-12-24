import type { LedgerResponse } from '@books/shared';

import type { MastersT } from '../../../shared/i18n/index.js';
import { formatDrCr } from '../../../shared/lib/money.js';
import type { DescriptionItem } from '../../../shared/ui/index.js';

export function ledgerDescriptionItems(
  ledger: LedgerResponse,
  resolveGroupPath: (groupId: string) => string,
  t: MastersT,
): DescriptionItem[] {
  const items: DescriptionItem[] = [
    { label: t('masters:ledger.field.code.label'), value: ledger.code ?? '—' },
    { label: t('masters:ledger.field.groupId.label'), value: resolveGroupPath(ledger.groupId) || '—' },
    { label: t('masters:ledger.field.openingBalance.label'), value: formatDrCr(ledger.openingBalance, ledger.openingDrCr) },
  ];
  if (ledger.isNonCashExpense) {
    items.push({ label: t('masters:ledger.field.isNonCashExpense.detailLabel'), value: t('masters:ledger.field.isNonCashExpense.yes') });
  }
  return items;
}
