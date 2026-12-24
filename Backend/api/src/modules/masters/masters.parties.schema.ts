/**
 * T-0311/WP-A/D5: moved verbatim to `@books/shared/masters/parties.ts`.
 * Re-exported here so no backend import path changes.
 */
export {
  partyType,
  gstinShape,
  panShape,
  stateCodeShape,
  listPartiesQuery,
  partyResponse,
  createPartyBody,
  updatePartyBody,
  type PartyType,
  type ListPartiesQuery,
  type PartyResponse,
  type CreatePartyBody,
  type UpdatePartyBody,
} from '@books/shared';
