/**
 * T-0311/WP-A/D5: moved verbatim to `@books/shared/masters/ledgers.ts`.
 * Re-exported here so no backend import path changes.
 */
export {
  listLedgersQuery,
  ledgerResponse,
  createLedgerBody,
  updateLedgerBody,
  type ListLedgersQuery,
  type LedgerResponse,
  type CreateLedgerBody,
  type UpdateLedgerBody,
} from '@books/shared';
