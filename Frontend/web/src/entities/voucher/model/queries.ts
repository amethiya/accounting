import { useQuery } from '@tanstack/react-query';

import { accountingKeys, getVoucher, getVoucherHistory, keepPreviousAccountingData, listVouchers } from '../../../shared/api/accounting.js';
import type { VoucherListParams } from '../../../shared/api/accounting.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/** A page of vouchers. Keeps the previous page on screen while the next loads, so paging never flashes a skeleton. */
export function useVoucherList(query: VoucherListParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: accountingKeys.vouchers(companyKey, query),
    queryFn: () => listVouchers(query),
    placeholderData: keepPreviousAccountingData(companyKey),
  });
}

/** One voucher with its lines (`null` id disables the query). */
export function useVoucher(id: string | null, companyId?: string) {
  const sessionKey = useCompanyKey();
  // The practice review screen reads a client's voucher without switching context (T-1102 D2).
  const companyKey = companyId ?? sessionKey;
  return useQuery({
    queryKey: accountingKeys.voucher(companyKey, id ?? ''),
    queryFn: () => getVoucher(id as string, companyId),
    enabled: id !== null,
  });
}

/** The edit log of one voucher, oldest first. */
export function useVoucherHistory(id: string | null, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: accountingKeys.history(companyKey, id ?? ''),
    queryFn: () => getVoucherHistory(id as string),
    enabled: id !== null && enabled,
  });
}
