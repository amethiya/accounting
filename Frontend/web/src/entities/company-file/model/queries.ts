import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { fileKeys, getFileFolders, listFiles } from '../../../shared/api/files.js';
import type { FileListParams } from '../../../shared/api/files.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/** Never served stale: bills, statements and requests add files from other screens. */
export function useCompanyFiles(params: FileListParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: fileKeys.list(companyKey, params),
    queryFn: ({ signal }) => listFiles(params, signal),
    enabled: companyKey !== '',
    // Keep the rows while paging or filtering, but never show one company's files under another.
    placeholderData: (previous, query) => (query?.queryKey[1] === companyKey ? previous : undefined),
    staleTime: 0,
    retry: false,
  });
}

export function useFileFolders() {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: fileKeys.folders(companyKey),
    queryFn: ({ signal }) => getFileFolders(signal),
    enabled: companyKey !== '',
    staleTime: 0,
    retry: false,
  });
}

export function useInvalidateCompanyFiles(): () => Promise<void> {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return useCallback(() => queryClient.invalidateQueries({ queryKey: fileKeys.company(companyKey) }), [queryClient, companyKey]);
}
