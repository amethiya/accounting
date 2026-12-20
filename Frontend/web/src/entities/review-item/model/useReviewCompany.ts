import { useContext, useMemo } from 'react';

import { ReviewCompanyContext } from './reviewCompanyContext.js';
import { companyKeyFor } from '../../../shared/api/masters.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/**
 * The company a review call belongs to: the pinned client under a `ReviewCompanyProvider`, otherwise
 * the acting company from the session. `companyId` is what to pass to the API (`undefined` means
 * "the session's"); `companyKey` is the query-key segment.
 */
export function useReviewCompany(): { companyId: string | undefined; companyKey: string } {
  const pinned = useContext(ReviewCompanyContext);
  const sessionKey = useCompanyKey();
  return useMemo(
    () => ({ companyId: pinned ?? undefined, companyKey: pinned ? companyKeyFor(pinned) : sessionKey }),
    [pinned, sessionKey],
  );
}
