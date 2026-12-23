import type { ItrPackInfo, ItrPackSection } from '@books/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { getItrPackInfo, reportKeys } from '../../../shared/api/reports.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/** The contents of one year's income-tax workbook (T-2005 #1). Counts follow the books, so it is always read fresh. */
export function useItrPackInfo(financialYearId: string) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: reportKeys.itrPack(companyKey, financialYearId),
    queryFn: () => getItrPackInfo(financialYearId),
    enabled: financialYearId !== '',
    staleTime: 0,
    retry: false,
  });
}

/** After a download, so the list of recent downloads shows it. */
export function useInvalidateItrPack(financialYearId: string): () => Promise<void> {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return () => queryClient.invalidateQueries({ queryKey: reportKeys.itrPack(companyKey, financialYearId) });
}

/** The sheets a download will hold: the cover always, then every available section the user left ticked. */
export function chosenPackSections(info: ItrPackInfo, unticked: ReadonlySet<ItrPackSection>): ItrPackSection[] {
  return info.sections.filter((s) => s.key === 'cover' || (s.available && !unticked.has(s.key))).map((s) => s.key);
}
