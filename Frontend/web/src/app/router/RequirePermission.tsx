import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useAllPermissions } from '../../shared/hooks/useAllPermissions.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Button, EmptyState } from '../../shared/ui/index.js';

export interface RequirePermissionProps {
  /** The permission key this route/area requires. An unknown or missing key
   * resolves to "not held" via `usePermission()` — fail-closed. */
  permission: string;
  /** When set, every one of these keys is required as well (profit-figure screens). */
  allOf?: readonly string[];
  children: ReactNode;
}

/**
 * Route-level permission gate (T-0311 WP-D). Renders `children` only when
 * the session holds `permission`; otherwise renders a full-page `EmptyState`
 * with a link back to Dashboard — never a redirect (a redirect back to a
 * route that itself redirects would loop; this renders in place instead).
 *
 * This is UI convenience only, exactly like `usePermission()`/`<Can>`: the
 * server remains the sole authority (HANDOFF §4.4). Wraps `/masters/*` with
 * `masters.view` and every ComingSoon route with the same key its `NAV_ITEMS`
 * entry uses (router.tsx).
 */
export function RequirePermission({ permission, allOf, children }: RequirePermissionProps) {
  const holdsKey = usePermission(permission);
  const holdsAll = useAllPermissions(allOf ?? []);
  const allowed = holdsKey && (allOf === undefined || holdsAll);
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
