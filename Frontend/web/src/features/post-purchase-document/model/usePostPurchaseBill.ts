import { useMutation } from '@tanstack/react-query';

import { useInvalidatePurchase } from '../../../entities/purchase-document/index.js';
import { postBill, postDebitNote } from '../../../shared/api/purchase.js';

/** Posts a saved bill draft (`purchase.approve`). The server numbers it, writes the voucher and brings the stock in. */
export function usePostPurchaseBill(type: 'purchase_bill' | 'debit_note' = 'purchase_bill') {
  const invalidate = useInvalidatePurchase();
  return useMutation({
    mutationFn: ({ id, expectedVersion }: { id: string; expectedVersion: number }) => (type === 'debit_note' ? postDebitNote : postBill)(id, expectedVersion),
    onSuccess: () => void invalidate(),
  });
}
