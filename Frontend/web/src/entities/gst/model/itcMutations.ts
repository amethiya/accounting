import { useMutation, useQueryClient } from '@tanstack/react-query';

import { deleteItcDecision, discardGst2bUpload, gstKeys, makeDraftBills, putItcDecision, retryGst2bUpload, uploadGstr2b } from '../../../shared/api/gst.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/** Uploads, discards and decisions change the active upload and every number derived from it, so all GST reads of the company are dropped. */
function useItcMutation<V, R>(send: (variables: V) => Promise<R>) {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return useMutation({
    mutationFn: send,
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: gstKeys.company(companyKey) });
    },
  });
}

export const useUploadGstr2b = () => useItcMutation(uploadGstr2b);
export const useDiscardGst2bUpload = () => useItcMutation(discardGst2bUpload);
export const useRetryGst2bUpload = () => useItcMutation(retryGst2bUpload);
export const useSetItcDecision = () => useItcMutation((v: { rowKey: string; body: Parameters<typeof putItcDecision>[1] }) => putItcDecision(v.rowKey, v.body));
/** New bills, and often new suppliers and items: everything that lists them is read again. */
export function useMakeDraftBills() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: makeDraftBills, onSettled: () => queryClient.invalidateQueries() });
}
export const useClearItcDecision = () => useItcMutation((rowKey: string) => deleteItcDecision(rowKey));
