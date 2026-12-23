import { useQuery } from '@tanstack/react-query';

import { getPracticeGstStatus, gstKeys } from '../../../shared/api/gst.js';
import type { PracticeGstStatusParams } from '../../../shared/api/gst.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';

/**
 * The firm's GST status board for a month (T-1915). While a filter or page loads, the previous rows stay on screen, but only
 * for the same firm and month: one month's statuses must never show under another month's label.
 */
export function usePracticeGstStatus(firmId: string | null, params: PracticeGstStatusParams) {
  const allowed = usePermission('company.view');
  return useQuery({
    queryKey: gstKeys.practiceStatus(firmId ?? '', params),
    queryFn: ({ signal }) => getPracticeGstStatus(firmId ?? '', params, signal),
    enabled: allowed && firmId !== null,
    staleTime: 0,
    placeholderData: (previous, previousQuery) => {
      const key = previousQuery?.queryKey;
      return key && key[2] === firmId && key[3] === params.period ? previous : undefined;
    },
  });
}
