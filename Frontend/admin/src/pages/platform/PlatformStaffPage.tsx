import { Users } from 'lucide-react';

import { PLATFORM_TEAM } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { EmptyState, PageContainer, PageHeader } from '../../shared/ui/index.js';
import { PeopleCard } from '../../widgets/people/index.js';

/** `/platform-users` (M45): the people who run the platform. A partner's people have their own card on the partner page. */
export function PlatformStaffPage() {
  const { t } = useAppTranslation('people');
  const canView = usePermission('users.view');
  const isPartner = useSessionStore((s) => s.defaultScope?.scopeType === 'partner');
  return (
    <PageContainer width="default">
      <PageHeader icon={Users} title={t('platform.title')} description={t('platform.description')} />
      {canView && !isPartner ? (
        <PeopleCard
          team={PLATFORM_TEAM}
          title={t('platform.listTitle')}
          description={t('platform.listDescription')}
          removeBody={t('platform.removeBody')}
          ownRolesLocked
        />
      ) : (
        <EmptyState title={t('platform.noAccess.title')} description={t('platform.noAccess.description')} />
      )}
    </PageContainer>
  );
}
