/**
 * T-0311/WP-A/D5: moved verbatim to `@books/shared/masters/ledger-groups.ts`.
 * Re-exported here so no backend import path changes.
 */
export {
  ledgerNature,
  listLedgerGroupsQuery,
  ledgerGroupResponse,
  createLedgerGroupBody,
  updateLedgerGroupBody,
  type LedgerNature,
  type ListLedgerGroupsQuery,
  type LedgerGroupResponse,
  type CreateLedgerGroupBody,
  type UpdateLedgerGroupBody,
} from '@books/shared';
