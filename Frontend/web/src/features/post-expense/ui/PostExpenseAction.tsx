import type { ExpenseDetail } from '@books/shared';
import { useState } from 'react';

import { PostExpenseDialog } from './PostExpenseDialog.js';
import { useExpensesTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, toast } from '../../../shared/ui/index.js';
import { usePostExpense } from '../model/usePostExpense.js';

export interface PostExpenseActionProps {
  expense: ExpenseDetail;
  onPosted: (result: { expense: ExpenseDetail; warnings: ExpenseDetail['issues']['warnings'] }) => void;
  /** The server says the expense moved on (a version conflict): the page reloads it. */
  onStale: () => void;
  onSubmitInstead?: (() => Promise<void>) | undefined;
}

/** "Post" on a draft (`expenses.approve`): the confirmation with the voucher lines, then the post call. */
export function PostExpenseAction({ expense, onPosted, onStale, onSubmitInstead }: PostExpenseActionProps) {
  const { t } = useExpensesTranslation();
  const [open, setOpen] = useState(false);
  const mutation = usePostExpense();

  async function confirm() {
    try {
      const result = await mutation.mutateAsync({ id: expense.id, expectedVersion: expense.version });
      toast({ tone: 'success', title: t('expenses:toast.posted', { number: result.expense.number ?? '' }) });
      onPosted(result);
    } catch (error) {
      // A review-required answer is handled inside the dialog; anything else reloads the expense.
      onStale();
      throw error;
    }
  }

  return (
    <Can permission="expenses.approve">
      <Button type="button" onClick={() => setOpen(true)}>
        {t('expenses:actions.post')}
      </Button>
      <PostExpenseDialog open={open} onOpenChange={setOpen} expense={expense} warnings={expense.issues.warnings} onConfirm={confirm} onSubmitInstead={onSubmitInstead} />
    </Can>
  );
}
