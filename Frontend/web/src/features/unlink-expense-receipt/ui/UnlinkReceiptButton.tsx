import { useMutation } from '@tanstack/react-query';
import { Unlink } from 'lucide-react';

import { useInvalidateReceipts, useReceiptPermissions } from '../../../entities/expense-receipt/index.js';
import { unlinkReceipt } from '../../../shared/api/expenses.js';
import { translateApiError, useExpensesTranslation } from '../../../shared/i18n/index.js';
import { Button, toast } from '../../../shared/ui/index.js';

/** "Unlink" a receipt from its draft expense (`expenses.edit`); the receipt goes back to the Receipts tab. Hidden when not allowed. */
export function UnlinkReceiptButton({ receiptId, onUnlinked }: { receiptId: string; onUnlinked: () => void }) {
  const { t } = useExpensesTranslation();
  const { canUnlink } = useReceiptPermissions();
  const invalidate = useInvalidateReceipts();
  const mutation = useMutation({
    mutationFn: () => unlinkReceipt(receiptId),
    onSuccess: () => {
      void invalidate();
      toast({ tone: 'success', title: t('expenses:receipts.toast.unlinked') });
      onUnlinked();
    },
    onError: (error) => toast({ tone: 'danger', title: translateApiError(error) }),
  });
  if (!canUnlink) return null;
  return (
    <Button type="button" variant="ghost" size="sm" loading={mutation.isPending} onClick={() => mutation.mutate()}>
      <Unlink aria-hidden="true" className="h-4 w-4" />
      {t('expenses:receipts.unlink')}
    </Button>
  );
}
