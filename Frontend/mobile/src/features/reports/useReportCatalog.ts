import { useQuery } from '@tanstack/react-query';

import { reportCatalog } from '../../shared/api/endpoints';
import { useWorkspaceKey } from '../../shared/session/useAccess';

export function useReportCatalog(companyId: string | undefined) {
  const key = useWorkspaceKey();
  return useQuery({ queryKey: [...key, 'reportCatalog', companyId ?? ''], queryFn: ({ signal }) => reportCatalog(companyId, signal) });
}
