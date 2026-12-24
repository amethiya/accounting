import { Navigate } from 'react-router-dom';

import { EXPENSE_LIST_PATH, useExpenseDefaults } from '../../entities/expense/index.js';
import { Skeleton } from '../../shared/ui/index.js';
import { ExpenseRecurringList } from '../../widgets/expense-recurring-list/index.js';

/** `/expenses/recurring` (T-1513 D1): the profiles, hidden (redirected) while `features.recurringExpenses` is off; fail closed until the defaults answer. */
export function ExpenseRecurringListPage() {
  const defaults = useExpenseDefaults();
  if (defaults.isLoading) return <Skeleton className="h-40 w-full" />;
  if (!defaults.data?.features.recurringExpenses) return <Navigate to={EXPENSE_LIST_PATH} replace />;
  return <ExpenseRecurringList />;
}
