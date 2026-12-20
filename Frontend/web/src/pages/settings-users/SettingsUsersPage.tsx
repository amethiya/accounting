import { ShieldCheck } from 'lucide-react';

import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useUsersTranslation } from '../../shared/i18n/index.js';
import { EmptyState, PageHeader } from '../../shared/ui/index.js';
import { MemberDirectory } from '../../widgets/member-directory/index.js';

/**
 * Settings, Users (T-0705 D1, D2): the people in this company. Renders when `users.view` is held
 * AND the server admitted the caller as the client itself; a practice user admitted through a firm
 * sees the explanation instead (the API would answer 403 `USERS_MANAGED_BY_CLIENT`).
 */
export function SettingsUsersPage() {
  const { t } = useUsersTranslation();
  const { context, via } = useActingContext();
  const companyId = context?.kind === 'company' ? context.companyId : null;
  const clientSide = via?.scopeType === 'company' || via?.scopeType === 'platform';

  if (!companyId || !clientSide) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <EmptyState
          icon={<ShieldCheck className="h-8 w-8" />}
          title={t('users:managedByClient.title')}
          description={t('users:managedByClient.body')}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('users:page.title')} description={t('users:page.description')} />
      <MemberDirectory scope={{ kind: 'company', companyId }} scopeName={via?.name ?? ''} />
    </div>
  );
}
