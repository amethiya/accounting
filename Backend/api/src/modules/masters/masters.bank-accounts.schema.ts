/**
 * T-0311/WP-A/D5: moved verbatim to `@books/shared/masters/bank-accounts.ts`.
 * Re-exported here so no backend import path changes.
 */
export {
  listBankAccountsQuery,
  bankAccountResponse,
  createBankAccountBody,
  updateBankAccountBody,
  type ListBankAccountsQuery,
  type BankAccountResponse,
  type CreateBankAccountBody,
  type UpdateBankAccountBody,
} from '@books/shared';
