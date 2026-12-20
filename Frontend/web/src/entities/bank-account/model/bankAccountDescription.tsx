import type { BankAccountResponse } from '@books/shared';

import type { MastersT } from '../../../shared/i18n/index.js';
import type { DescriptionItem } from '../../../shared/ui/index.js';

export function bankAccountDescriptionItems(bankAccount: BankAccountResponse, t: MastersT): DescriptionItem[] {
  return [
    { label: t('masters:bankAccount.list.column.bankName'), value: bankAccount.bankName ?? '—' },
    { label: t('masters:bankAccount.field.accountNumber.label'), value: <span className="tabular-nums">{bankAccount.accountNumber}</span> },
    { label: t('masters:bankAccount.field.ifsc.label'), value: bankAccount.ifsc },
    { label: t('masters:bankAccount.field.branch.label'), value: bankAccount.branch ?? '—' },
  ];
}
