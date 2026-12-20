import { useMutation } from '@tanstack/react-query';

import { useInvalidatePurchase } from '../../../entities/purchase-document/index.js';
import { issuePurchaseOrder } from '../../../shared/api/purchase.js';

/** Issues a saved draft purchase order (`purchase.create`): the server numbers it. No voucher is written and no stock moves. */
export function useIssuePurchaseOrder() {
  const invalidate = useInvalidatePurchase();
  return useMutation({
    mutationFn: ({ id, expectedVersion }: { id: string; expectedVersion: number }) => issuePurchaseOrder(id, expectedVersion),
    onSuccess: () => void invalidate(),
  });
}
