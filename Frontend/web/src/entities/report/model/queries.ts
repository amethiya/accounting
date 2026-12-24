import type { ReportCatalogItem, ReportCatalogResponse, ReportKey } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getReportCatalog, reportKeys, setReportFavourite } from '../../../shared/api/reports.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { toast } from '../../../shared/ui/index.js';

/** The reports this user may open in the active company, grouped, with each report's export/print flags and favourites. */
export function useReportCatalog() {
  const companyKey = useCompanyKey();
  return useQuery({ queryKey: reportKeys.catalog(companyKey), queryFn: getReportCatalog, staleTime: 60_000 });
}

/** One report's catalogue row. `undefined` while loading or when the server did not list it: callers treat that as no access (fail closed). */
export function useReportCatalogItem(key: ReportKey): ReportCatalogItem | undefined {
  const catalog = useReportCatalog();
  for (const group of catalog.data?.groups ?? []) {
    const found = group.items.find((item) => item.key === key);
    if (found) return found;
  }
  return undefined;
}

function withFavourite(data: ReportCatalogResponse, key: ReportKey, favourite: boolean): ReportCatalogResponse {
  const rest = data.favourites.filter((k) => k !== key);
  return {
    groups: data.groups.map((g) => ({ ...g, items: g.items.map((i) => (i.key === key ? { ...i, favourite } : i)) })),
    favourites: favourite ? [...rest, key] : rest,
  };
}

/** Star or unstar a report. Optimistic; rolls back and says so when the server refuses. */
export function useToggleFavourite(errorMessage: string) {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  const queryKey = reportKeys.catalog(companyKey);
  return useMutation({
    mutationFn: ({ key, favourite }: { key: ReportKey; favourite: boolean }) => setReportFavourite(key, favourite),
    onMutate: async ({ key, favourite }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<ReportCatalogResponse>(queryKey);
      if (previous) queryClient.setQueryData(queryKey, withFavourite(previous, key, favourite));
      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(queryKey, context.previous);
      toast({ tone: 'danger', title: errorMessage });
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey }),
  });
}
