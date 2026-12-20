import type { CreateClientBody, Engagement } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { createClient } from '../../../shared/api/practice.js';

/** Creates a client company for the firm (company, starter masters and engagement in one transaction). */
export function useAddPracticeClient(firmId: string) {
  const queryClient = useQueryClient();
  return useMutation<Engagement, unknown, CreateClientBody>({
    mutationFn: (body) => createClient(firmId, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['practice'] });
      // The new company must show in the switcher's next search.
      void queryClient.invalidateQueries({ queryKey: ['switcher'] });
    },
  });
}
