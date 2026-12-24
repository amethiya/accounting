import { useMutation } from '@tanstack/react-query';
import { RotateCw } from 'lucide-react';

import { useInvalidateReceipts, useReceiptPermissions } from '../../../entities/expense-receipt/index.js';
import { retryReceipt } from '../../../shared/api/expenses.js';
import { translateApiError, useExpensesTranslation } from '../../../shared/i18n/index.js';
import { Button, toast } from '../../../shared/ui/index.js';

/** "Retry" on a failed receipt (`expenses.create`): asks the API to read it again; the caller's polling picks the result up. */
export function RetryReceiptButton({ receiptId, size = 'sm' }: { receiptId: string; size?: 'sm' | 'md' }) {
  const { t } = useExpensesTranslation();
  const { canRetry } = useReceiptPermissions();
  const invalidate = useInvalidateReceipts();
  const mutation = useMutation({
    mutationFn: () => retryReceipt(receiptId),
    onSuccess: () => invalidate(),
    onError: (error) => toast({ tone: 'danger', title: translateApiError(error) }),
  });
  if (!canRetry) return null;
  return (
    <Button type="button" variant="outline" size={size} loading={mutation.isPending} onClick={() => mutation.mutate()}>
      <RotateCw aria-hidden="true" className="h-4 w-4" />
      {t('common:actions.retry')}
    </Button>
  );
}
