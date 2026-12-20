import { useMutation } from '@tanstack/react-query';

import { useInvalidateSales } from '../../../entities/sales-document/index.js';
import { postCreditNote, postInvoice } from '../../../shared/api/sales.js';

/** Posts a saved invoice or credit note draft (`sales.approve`). The server numbers it, writes the voucher and moves the stock. */
export function usePostSalesDocument(type: 'sales_invoice' | 'credit_note' = 'sales_invoice') {
  const invalidate = useInvalidateSales();
  return useMutation({
    mutationFn: ({ id, expectedVersion }: { id: string; expectedVersion: number }) => (type === 'credit_note' ? postCreditNote : postInvoice)(id, expectedVersion),
    onSuccess: () => void invalidate(),
  });
}
