import { useMutation } from '@tanstack/react-query';

import { useInvalidateSales } from '../../../entities/sales-document/index.js';
import { issueSalesDocument } from '../../../shared/api/sales.js';
import type { SalesOrderLikeType } from '../../../shared/api/sales.js';

/** Issues a saved quotation, order or challan: the server numbers it and (challan) moves the stock. */
export function useIssueSalesDocument(type: SalesOrderLikeType) {
  const invalidate = useInvalidateSales();
  return useMutation({
    mutationFn: ({ id, expectedVersion }: { id: string; expectedVersion: number }) => issueSalesDocument(type, id, expectedVersion),
    onSuccess: () => void invalidate(),
  });
}
