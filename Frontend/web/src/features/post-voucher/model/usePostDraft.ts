import type { VoucherWriteView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';

import { postDraftVoucher } from '../../../shared/api/accounting.js';
import { useInvalidateAccounting } from '../../../shared/hooks/useInvalidateAccounting.js';

/** Posts a saved draft (`accounting.approve`). The server numbers it gaplessly. */
export function usePostDraft() {
  const invalidate = useInvalidateAccounting();
  return useMutation<VoucherWriteView, unknown, { id: string; expectedVersion: number }>({
    mutationFn: ({ id, expectedVersion }) => postDraftVoucher(id, expectedVersion),
    onSuccess: () => void invalidate(),
  });
}
