import type { AccessEntry } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { restoreAccess, revokeAccess } from '../../shared/api/practice.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { ConfirmDialog, toast } from '../../shared/ui/index.js';

export interface ChangeAccessDialogProps {
  companyId: string;
  entry: AccessEntry;
  /** Revoke an active engagement, or restore a revoked one. */
  action: 'revoke' | 'restore';
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Revoke and restore a CA firm's access from the client side (T-0603 B). Each names the firm;
 * revoke also says how many of its staff lose access. The caller shows the trigger to holders
 * of `users.edit`, and Restore only for `revoked` entries; the server decides.
 */
export function ChangeAccessDialog({ companyId, entry, action, open, onOpenChange }: ChangeAccessDialogProps) {
  const { t } = useAppTranslation('practice');
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => (action === 'revoke' ? revokeAccess(companyId, entry.engagementId) : restoreAccess(companyId, entry.engagementId)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['access'] });
    },
  });
  const firm = entry.caFirmName;
  const staffCount = entry.staff.length;

  const title =
    action === 'revoke' ? t('access.revokeDialog.title', { firm }) : t('access.restoreDialog.title', { firm });
  const description =
    action === 'restore'
      ? t('access.restoreDialog.body', { firm })
      : staffCount > 0
        ? t('access.revokeDialog.body', { firm, count: staffCount })
        : t('access.revokeDialog.bodyNone', { firm });

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      tone={action === 'revoke' ? 'danger' : 'default'}
      title={title}
      description={description}
      confirmLabel={action === 'revoke' ? t('access.revokeDialog.confirm') : t('access.restoreDialog.confirm')}
      onConfirm={async () => {
        try {
          await mutation.mutateAsync();
          toast({
            tone: 'success',
            title: action === 'revoke' ? t('access.revokeDialog.toast', { firm }) : t('access.restoreDialog.toast', { firm }),
          });
        } catch (error) {
          toast({ tone: 'danger', title: translateApiError(error) });
          throw error;
        }
      }}
    />
  );
}
