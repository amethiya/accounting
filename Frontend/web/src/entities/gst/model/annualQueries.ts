import type { SaveGstAnnualReturnBody } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getPracticeGstAnnual, gstKeys, saveGstAnnualReturn } from '../../../shared/api/gst.js';
import type { PracticeGstAnnualParams } from '../../../shared/api/gst.js';

/** The yearly GST return of every client (T-5803). Old rows stay while a filter loads, but only for the same firm and year. */
export function usePracticeGstAnnual(firmId: string | null, params: PracticeGstAnnualParams) {
  return useQuery({
    queryKey: gstKeys.practiceAnnual(firmId ?? '', params),
    queryFn: ({ signal }) => getPracticeGstAnnual(firmId ?? '', params, signal),
    enabled: firmId !== null,
    staleTime: 0,
    placeholderData: (previous, previousQuery) => {
      const key = previousQuery?.queryKey;
      return key && key[2] === firmId && key[3] === params.fy ? previous : undefined;
    },
  });
}

export function useSaveGstAnnualReturn(companyId: string, fy: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SaveGstAnnualReturnBody) => saveGstAnnualReturn(companyId, fy, body),
    // After a conflict the board must show the newer record too.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['gst', 'practice-annual'] }),
  });
}
