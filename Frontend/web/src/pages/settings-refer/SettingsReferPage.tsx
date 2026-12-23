import { useQueryClient } from '@tanstack/react-query';
import { Gift } from 'lucide-react';

import { ReferralPanel, useReferral } from '../../entities/referral/index.js';
import { applyReferralCode } from '../../shared/api/billing.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, EmptyState, PageHeader, Skeleton } from '../../shared/ui/index.js';

/** Settings, Refer and earn: this company's code, its money off, and who joined with the code. */
export function SettingsReferPage() {
  const { t } = useAppTranslation(['referral', 'billing']);
  const canEdit = usePermission('settings.edit');
  const queryClient = useQueryClient();
  const { query, queryKey, clientSide } = useReferral();
  const useCode = async (code: string) => queryClient.setQueryData(queryKey, await applyReferralCode(code));
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('referral:title')} description={t('referral:description')} />
      {!clientSide ? (
        <EmptyState icon={Gift} title={t('billing:mine.clientOnly')} description={t('billing:mine.clientOnlyHint')} />
      ) : query.data ? (
        <ReferralPanel overview={query.data} onUseCode={canEdit ? useCode : undefined} />
      ) : query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('referral:load')} />
      ) : (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      )}
    </div>
  );
}
