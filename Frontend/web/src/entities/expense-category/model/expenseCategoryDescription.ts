import type { ExpenseCategoryResponse } from '@books/shared';

import type { MastersT } from '../../../shared/i18n/index.js';
import type { DescriptionItem } from '../../../shared/ui/index.js';

export function expenseCategoryDescriptionItems(
  expenseCategory: ExpenseCategoryResponse,
  resolveLedgerName: (id: string | null) => string,
  t: MastersT,
): DescriptionItem[] {
  return [{ label: t('masters:expenseCategory.field.ledgerId.label'), value: resolveLedgerName(expenseCategory.ledgerId) }];
}
