/**
 * T-0311/WP-A/D5: moved verbatim to `@books/shared/masters/hsn-codes.ts`.
 * Re-exported here so no backend import path changes.
 */
export {
  hsnKind,
  listHsnCodesQuery,
  hsnCodeResponse,
  createHsnCodeBody,
  updateHsnCodeBody,
  type HsnKind,
  type ListHsnCodesQuery,
  type HsnCodeResponse,
  type CreateHsnCodeBody,
  type UpdateHsnCodeBody,
} from '@books/shared';
