import type { CreateTdsDepositBody, CreateTdsEntryBody, SetTdsChallanBody, SetTdsPartySectionBody } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import {
  cancelTdsDeposit,
  cancelTdsEntry,
  createTdsDeposit,
  createTdsEntry,
  excludeTdsDocument,
  includeTdsDocument,
  matchTdsEntry,
  putTdsChallan,
  putTdsPartySection,
  putTdsSettings,
} from '../../../shared/api/tds.js';

/** Recording tax also moves bill balances, ledgers and vouchers, so every read on screen is refreshed, not only the tax ones. */
function useTdsMutation<V, R>(send: (variables: V) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: send, onSettled: () => queryClient.invalidateQueries() });
}

export const useSaveTdsSettings = () => useTdsMutation(putTdsSettings);
export const useSetTdsPartySection = () => useTdsMutation((v: { partyId: string; body: SetTdsPartySectionBody }) => putTdsPartySection(v.partyId, v.body));
export const useExcludeTdsDocument = () => useTdsMutation(excludeTdsDocument);
export const useIncludeTdsDocument = () => useTdsMutation(includeTdsDocument);
export const useCreateTdsEntry = () => useTdsMutation((body: CreateTdsEntryBody) => createTdsEntry(body));
export const useMatchTdsEntry = () => useTdsMutation((id: string) => matchTdsEntry(id));
export const useCancelTdsEntry = () => useTdsMutation((v: { id: string; reason: string }) => cancelTdsEntry(v.id, v.reason));
export const useCreateTdsDeposit = () => useTdsMutation((body: CreateTdsDepositBody) => createTdsDeposit(body));
export const useSetTdsChallan = () => useTdsMutation((v: { id: string; body: SetTdsChallanBody }) => putTdsChallan(v.id, v.body));
export const useCancelTdsDeposit = () => useTdsMutation((v: { id: string; reason: string }) => cancelTdsDeposit(v.id, v.reason));
