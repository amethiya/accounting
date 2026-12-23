import { ShieldCheck } from 'lucide-react';

import { ManageRoles } from '../../features/manage-roles/index.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useRolesTranslation } from '../../shared/i18n/index.js';
import { EmptyState, PageHeader } from '../../shared/ui/index.js';

/** Settings, Roles (M48). Like Users, only the client side opens it: a firm working in the books does not manage the client's people. */
export function SettingsRolesPage() {
  const { t } = useRolesTranslation();
  const { context, via } = useActingContext();
  const companyId = context?.kind === 'company' ? context.companyId : null;
  const clientSide = via?.scopeType === 'company' || via?.scopeType === 'platform';
  if (!companyId || !clientSide) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <EmptyState icon={<ShieldCheck className="h-8 w-8" />} title={t('roles:managedByClient.title')} description={t('roles:managedByClient.body')} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('roles:title')} description={t('roles:companyDescription')} />
      <ManageRoles scope={{ kind: 'company', companyId }} />
    </div>
  );
}
