import type { UpdateVoucherBody, VoucherWriteView } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { accountingKeys, updateVoucher } from '../../../shared/api/accounting.js';
import { useInvalidateAccounting } from '../../../shared/hooks/useInvalidateAccounting.js';

/**
 * Edits a draft, or a posted voucher with a reason (`accounting.approve`, Q-ACC-20 A). The caller sends the version it loaded.
 * `companyId` is the practice review screen's per-request company (T-1102 D6): the save goes to that client, the cache that
 * is dropped is that client's.
 */
export function useUpdateVoucher(companyId?: string) {
  const invalidate = useInvalidateAccounting();
  const queryClient = useQueryClient();
  return useMutation<VoucherWriteView, unknown, { id: string; body: UpdateVoucherBody }>({
    mutationFn: ({ id, body }) => updateVoucher(id, body, companyId),
    onSuccess: () => {
      if (companyId) void queryClient.invalidateQueries({ queryKey: accountingKeys.all(companyId) });
      else void invalidate();
    },
  });
}
