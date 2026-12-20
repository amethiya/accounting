/** Where the Expenses screens live (T-1511 D1). `/expenses` lands on the list; T-1512 and T-1513 add their tabs. */
export const EXPENSES_PATH = '/expenses';
export const EXPENSE_LIST_PATH = '/expenses/list';
export const NEW_EXPENSE_PATH = '/expenses/new';
export const expensePath = (id: string): string => `${EXPENSES_PATH}/${id}`;

/** Recurring expense profiles (T-1513 D1). */
export const RECURRING_EXPENSES_PATH = '/expenses/recurring';
export const NEW_RECURRING_EXPENSE_PATH = '/expenses/recurring/new';
export const recurringExpensePath = (id: string): string => `${RECURRING_EXPENSES_PATH}/${id}`;
