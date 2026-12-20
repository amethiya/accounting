import { useMutation, useQueryClient } from '@tanstack/react-query';

import { putGstSettings, putRateClassifications, putUnitMappings, gstKeys } from '../../../shared/api/gst.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/**
 * A GST save drops every cached GST read of this company: the readiness checklist and the totals depend on the settings,
 * the 0% classification and the unit mappings (AC 2: classify, go back to the centre, the warning is gone).
 */
function useGstMutation<B, R>(send: (body: B) => Promise<R>) {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return useMutation({
    mutationFn: send,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: gstKeys.company(companyKey) });
    },
  });
}

export const useSaveGstSettings = () => useGstMutation(putGstSettings);
export const useSaveRateClassifications = () => useGstMutation(putRateClassifications);
export const useSaveUnitMappings = () => useGstMutation(putUnitMappings);
