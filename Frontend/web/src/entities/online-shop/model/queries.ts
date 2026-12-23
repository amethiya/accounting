import type { UpdateOnlineShopBody } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { listOnlineShops, updateOnlineShop } from '../../../shared/api/online-sales.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';

const shopsKey = (companyKey: string) => ['onlineShops', companyKey] as const;

export function useOnlineShops() {
  const companyKey = useCompanyKey();
  const allowed = usePermission('sales.view');
  return useQuery({
    queryKey: shopsKey(companyKey),
    queryFn: ({ signal }) => listOnlineShops(signal),
    enabled: allowed && companyKey !== '',
    staleTime: 0,
  });
}

/** The shop's GSTIN is in GSTR-1, so the GST figures are read again as well. */
export function useUpdateOnlineShop(id: string) {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return useMutation({
    mutationFn: (body: UpdateOnlineShopBody) => updateOnlineShop(id, body),
    onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: shopsKey(companyKey) }), queryClient.invalidateQueries({ queryKey: ['gst', companyKey] })]),
  });
}
