import { useAccountingTranslation } from '../../../shared/i18n/index.js';
import { ReasonDialog } from '../../../shared/ui/index.js';

export interface EditReasonDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (reason: string) => Promise<void>;
}

/** Editing a posted voucher is allowed, with history (Q-ACC-03 A), so it asks for a reason that goes into the edit log. */
export function EditReasonDialog({ open, onOpenChange, onSubmit }: EditReasonDialogProps) {
  const { t } = useAccountingTranslation();
  return (
    <ReasonDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('accounting:edit.reason.title')}
      description={t('accounting:edit.reason.body')}
      reasonLabel={t('accounting:edit.reason.label')}
      confirmLabel={t('accounting:edit.reason.confirm')}
      cancelLabel={t('common:actions.cancel')}
      onSubmit={onSubmit}
    />
  );
}
