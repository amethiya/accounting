import { Navigate } from 'react-router-dom';

import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useUsersTranslation } from '../../shared/i18n/index.js';
import { PageContainer, PageHeader } from '../../shared/ui/index.js';
import { MemberDirectory } from '../../widgets/member-directory/index.js';

/** Practice, Team (T-0705 D1): the firm's staff, with "Sees all clients" on firm-wide members. */
export function PracticeTeamPage() {
  const { t } = useUsersTranslation();
  const { context, via } = useActingContext();
  if (context?.kind !== 'scope' || context.scopeType !== 'ca_firm' || !context.scopeId) {
    return <Navigate to="/" replace />;
  }
  return (
    <PageContainer width="wide" className="flex flex-col gap-4">
      <PageHeader title={t('users:team.title')} description={t('users:team.description')} />
      <MemberDirectory scope={{ kind: 'ca_firm', firmId: context.scopeId }} scopeName={via?.name ?? ''} />
    </PageContainer>
  );
}
