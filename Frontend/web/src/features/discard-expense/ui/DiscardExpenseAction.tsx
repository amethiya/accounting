import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useInvalidateExpenses } from '../../../entities/expense/index.js';
import { discardExpense } from '../../../shared/api/expenses.js';
import { translateApiError, useExpensesTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface DiscardExpenseActionProps {
  expense: { id: string; version: number };
  onDiscarded: () => void;
  onStale: () => void;
}

/** "Discard draft" (`expenses.edit`): drops an unnumbered draft that is not under review, behind a danger confirmation. */
export function DiscardExpenseAction({ expense, onDiscarded, onStale }: DiscardExpenseActionProps) {
  const { t } = useExpensesTranslation();
  const invalidate = useInvalidateExpenses();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({ mutationFn: () => discardExpense(expense.id, expense.version) });

  async function confirm() {
    try {
      await mutation.mutateAsync();
      toast({ tone: 'success', title: t('expenses:toast.discarded') });
      onDiscarded();
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
      onStale();
    } finally {
      void invalidate();
    }
  }

  return (
    <Can permission="expenses.edit">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {t('expenses:actions.discard')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={t('expenses:discard.title')}
        description={t('expenses:discard.body')}
        confirmLabel={t('expenses:discard.confirm')}
        onConfirm={confirm}
      />
    </Can>
  );
}
