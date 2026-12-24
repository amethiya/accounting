import { Navigate } from 'react-router-dom';

import { ManageRoles } from '../../features/manage-roles/index.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useRolesTranslation } from '../../shared/i18n/index.js';
import { PageContainer, PageHeader } from '../../shared/ui/index.js';

/** Practice, Roles (M48): the roles the firm gives its own team. */
export function PracticeRolesPage() {
  const { t } = useRolesTranslation();
  const { context } = useActingContext();
  if (context?.kind !== 'scope' || context.scopeType !== 'ca_firm' || !context.scopeId) return <Navigate to="/" replace />;
  return (
    <PageContainer className="flex flex-col gap-6">
      <PageHeader title={t('roles:title')} description={t('roles:firmDescription')} />
      <ManageRoles scope={{ kind: 'ca_firm', firmId: context.scopeId }} />
    </PageContainer>
  );
}
