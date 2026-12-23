import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { EmptyState, PageContainer, PageHeader } from '../../shared/ui/index.js';

/** These pages are for the platform's own people: a partner holds some of the same permissions. The server refuses them too. */
export function PlatformOnly({ permission, icon, title, children }: { permission: string; icon: LucideIcon; title: string; children: ReactNode }) {
  const { t } = useAppTranslation('customers');
  const allowed = usePermission(permission);
  const isPlatform = useSessionStore((s) => s.defaultScope?.scopeType === 'platform');
  if (allowed && isPlatform) return children;
  return (
    <PageContainer width="wide">
      <PageHeader icon={icon} title={title} />
      <EmptyState title={t('noAccess.title')} description={t('noAccess.description')} />
    </PageContainer>
  );
}
