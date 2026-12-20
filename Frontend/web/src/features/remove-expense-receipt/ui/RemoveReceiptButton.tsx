import { useMutation } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import { useInvalidateReceipts, useReceiptPermissions } from '../../../entities/expense-receipt/index.js';
import { removeReceipt } from '../../../shared/api/expenses.js';
import { translateApiError, useExpensesTranslation } from '../../../shared/i18n/index.js';
import { Button, ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface RemoveReceiptButtonProps {
  receiptId: string;
  fileName: string;
  uploadedById: string;
  onRemoved: () => void;
  /** `icon` for table rows (label stays for screen readers). */
  variant?: 'text' | 'icon';
}

/** "Remove" a receipt behind a confirmation. Hidden unless the user uploaded it (or approves) and has `expenses.edit`. */
export function RemoveReceiptButton({ receiptId, fileName, uploadedById, onRemoved, variant = 'text' }: RemoveReceiptButtonProps) {
  const { t } = useExpensesTranslation();
  const { canRemove } = useReceiptPermissions();
  const invalidate = useInvalidateReceipts();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({ mutationFn: () => removeReceipt(receiptId) });
  if (!canRemove(uploadedById)) return null;

  async function confirm() {
    try {
      await mutation.mutateAsync();
      toast({ tone: 'success', title: t('expenses:receipts.toast.removed') });
      onRemoved();
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
      throw error;
    } finally {
      void invalidate();
    }
  }

  return (
    <>
      <Button type="button" variant="ghost" size="sm" aria-label={variant === 'icon' ? t('expenses:receipts.remove') : undefined} onClick={() => setOpen(true)}>
        <Trash2 aria-hidden="true" className="h-4 w-4" />
        {variant === 'icon' ? null : t('expenses:receipts.remove')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={t('expenses:receipts.removeConfirm.title')}
        description={t('expenses:receipts.removeConfirm.body', { name: fileName })}
        confirmLabel={t('expenses:receipts.removeConfirm.confirm')}
        onConfirm={confirm}
      />
    </>
  );
}
