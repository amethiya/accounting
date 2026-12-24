import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useInvalidateExpenses } from '../../../entities/expense/index.js';
import { voidExpense } from '../../../shared/api/expenses.js';
import { useExpensesTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, ReasonDialog, toast } from '../../../shared/ui/index.js';

export interface VoidExpenseActionProps {
  expense: { id: string; version: number; number: string | null };
  onVoided: () => void;
  /** The server says the expense moved on (a version conflict): the page reloads it. */
  onStale: () => void;
}

/**
 * "Cancel expense" (`expenses.delete`): a posted expense is cancelled with a written reason. The number stays in the
 * register and the voucher is voided (T-1503). The button says Cancel, the API says void.
 */
export function VoidExpenseAction({ expense, onVoided, onStale }: VoidExpenseActionProps) {
  const { t } = useExpensesTranslation();
  const invalidate = useInvalidateExpenses();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({ mutationFn: (reason: string) => voidExpense(expense.id, expense.version, reason) });

  async function submit(reason: string) {
    try {
      await mutation.mutateAsync(reason);
    } catch (error) {
      onStale();
      throw error;
    } finally {
      void invalidate();
    }
    toast({ tone: 'success', title: t('expenses:toast.cancelled') });
    onVoided();
  }

  return (
    <Can permission="expenses.delete">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {t('expenses:actions.cancelExpense')}
      </Button>
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={t('expenses:cancel.title')}
        description={t('expenses:cancel.body', { number: expense.number ?? '' })}
        reasonLabel={t('expenses:cancel.reason')}
        confirmLabel={t('expenses:cancel.confirm')}
        cancelLabel={t('common:actions.cancel')}
        onSubmit={submit}
      />
    </Can>
  );
}
