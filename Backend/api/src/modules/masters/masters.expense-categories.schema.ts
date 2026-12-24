/**
 * T-0311/WP-A/D5: moved verbatim to `@books/shared/masters/expense-categories.ts`.
 * Re-exported here so no backend import path changes.
 */
export {
  listExpenseCategoriesQuery,
  expenseCategoryResponse,
  createExpenseCategoryBody,
  updateExpenseCategoryBody,
  type ListExpenseCategoriesQuery,
  type ExpenseCategoryResponse,
  type CreateExpenseCategoryBody,
  type UpdateExpenseCategoryBody,
} from '@books/shared';
