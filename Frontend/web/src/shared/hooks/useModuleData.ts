import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useCompanyKey } from './useCompanyKey.js';

/** A read of a specialist module, cached under the active company. `key` names the call and carries its parameters. */
export function useModuleQuery<T>(key: readonly unknown[], load: (signal: AbortSignal) => Promise<T>, enabled = true, timing: { staleTime?: number; refetchInterval?: number } = {}) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: ['module', companyKey, ...key],
    queryFn: ({ signal }) => load(signal),
    enabled: enabled && companyKey !== '',
    placeholderData: keepPreviousData,
    ...timing,
  });
}

/**
 * A write of a specialist module. These writes also post entries, move stock or create sales and purchase documents, so
 * everything cached for this session is marked stale rather than guessing which lists changed.
 */
export function useModuleMutation<V, T>(send: (input: V) => Promise<T>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: send, onSuccess: () => void queryClient.invalidateQueries() });
}
