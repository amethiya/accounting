import { useDeleteBudget } from '../../../entities/budget/index.js';
import { translateApiError, useBudgetsTranslation } from '../../../shared/i18n/index.js';
import { ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface DeleteBudgetDialogProps {
  budget: { id: string; name: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
}

/** Deleting a budget removes a plan only; the posted entries it was compared with stay. */
export function DeleteBudgetDialog({ budget, open, onOpenChange, onDeleted }: DeleteBudgetDialogProps) {
  const { t } = useBudgetsTranslation();
  const remove = useDeleteBudget();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('budgets:delete.title', { name: budget.name })}
      description={t('budgets:delete.body')}
      confirmLabel={t('budgets:delete.action')}
      tone="danger"
      onConfirm={async () => {
        try {
          await remove.mutateAsync(budget.id);
          toast({ tone: 'success', title: t('budgets:delete.done') });
          onDeleted();
        } catch (error) {
          toast({ tone: 'danger', title: translateApiError(error) });
          onOpenChange(false);
        }
      }}
    />
  );
}
