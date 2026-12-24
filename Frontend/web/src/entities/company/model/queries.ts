import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { companyKeys, fetchCompanyLogo, getCompanyProfile } from '../../../shared/api/companyProfile.js';

export function useCompanyProfile(companyId: string | null) {
  return useQuery({
    queryKey: companyKeys.profile(companyId ?? ''),
    queryFn: ({ signal }) => getCompanyProfile(companyId as string, signal),
    enabled: companyId !== null,
  });
}

/**
 * The logo as an object URL. Fetched with the session's auth (a plain `<img src>` would not carry
 * it), cached by the logo's `updatedAt` so a new upload shows at once, and revoked when it
 * changes or the screen unmounts.
 */
export function useCompanyLogoUrl(companyId: string | null, updatedAt: string | null): string | null {
  const query = useQuery({
    queryKey: companyKeys.logo(companyId ?? '', updatedAt ?? ''),
    queryFn: ({ signal }) => fetchCompanyLogo(companyId as string, signal),
    enabled: companyId !== null && updatedAt !== null,
    staleTime: Infinity,
    gcTime: 0,
  });
  const blob = query.data?.blob ?? null;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blob]);
  return url;
}

/** After a profile or logo change: the switcher and the page re-read the name. The tenant's other caches stay (same company). */
export function useInvalidateCompany(): () => Promise<void> {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: companyKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['switcher'] }),
    ]);
  };
}
