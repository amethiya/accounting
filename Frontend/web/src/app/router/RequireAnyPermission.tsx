import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useAppTranslation } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Button, EmptyState } from '../../shared/ui/index.js';

export interface RequireAnyPermissionProps {
  /** Holding any one of these opens the route. An empty list opens nothing (fail-closed). */
  permissions: readonly string[];
  children: ReactNode;
}

/**
 * Route gate for a screen several permissions can open (T-1103: My submissions needs any
 * `<module>.create`, Approvals any `<module>.approve`). Same no-access state as `RequirePermission`;
 * UI convenience only, the server stays the authority (HANDOFF section 4.4).
 */
export function RequireAnyPermission({ permissions, children }: RequireAnyPermissionProps) {
  const allowed = useSessionStore((state) => state.status === 'authenticated' && permissions.some((key) => state.permissions.includes(key)));
  const { t } = useAppTranslation('common');
  if (!allowed) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <EmptyState
          title={t('noAccess.title')}
          description={t('noAccess.description')}
          action={
            <Button asChild>
              <Link to="/">{t('noAccess.back')}</Link>
            </Button>
          }
        />
      </div>
    );
  }
  return <>{children}</>;
}
