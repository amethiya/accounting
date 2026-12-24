import type { Engagement } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { endEngagement } from '../../shared/api/practice.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { ConfirmDialog, toast } from '../../shared/ui/index.js';

export interface EndEngagementDialogProps {
  engagement: Engagement;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * "End engagement with {company}?" (T-0603 B). The firm and its staff lose access to the books
 * immediately. The caller shows it only to holders of `company.edit`; the server decides.
 */
export function EndEngagementDialog({ engagement, open, onOpenChange }: EndEngagementDialogProps) {
  const { t } = useAppTranslation('practice');
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => endEngagement(engagement.caFirmId, engagement.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['practice'] });
      void queryClient.invalidateQueries({ queryKey: ['switcher'] });
    },
  });

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      tone="danger"
      title={t('endEngagement.title', { company: engagement.companyName })}
      description={t('endEngagement.body', { firm: engagement.caFirmName })}
      consequences={
        <ul>
          <li>{t('endEngagement.consequence.queue')}</li>
          <li>{t('endEngagement.consequence.records')}</li>
        </ul>
      }
      confirmLabel={t('endEngagement.confirm')}
      onConfirm={async () => {
        try {
          await mutation.mutateAsync();
          toast({ tone: 'success', title: t('endEngagement.toast', { company: engagement.companyName }) });
        } catch (error) {
          toast({ tone: 'danger', title: translateApiError(error) });
          throw error; // keeps the dialog open to retry
        }
      }}
    />
  );
}
