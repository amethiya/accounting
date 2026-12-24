import { useMutation } from '@tanstack/react-query';

import { useInvalidateExpenses } from '../../../entities/expense/index.js';
import { postExpense } from '../../../shared/api/expenses.js';

/** Posts a saved expense draft (`expenses.approve`). The server numbers it and writes the voucher. */
export function usePostExpense() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: ({ id, expectedVersion }: { id: string; expectedVersion: number }) => postExpense(id, expectedVersion),
    onSuccess: () => void invalidate(),
  });
}
