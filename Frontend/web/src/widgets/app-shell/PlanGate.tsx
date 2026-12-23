import { planFeatureForPath } from '@books/shared';
import { Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { planNotice } from './planNotice.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { canOpenFeature, useEntitlementsView } from '../../shared/lib/entitlements.js';
import { Alert, EmptyState } from '../../shared/ui/index.js';

const BILLING_PATH = '/settings/billing';

/** What the plan does to a page (T-2202): a closed page, one line above it, or nothing. The server enforces the same rules. */
export function PlanGate({ path, children }: { path: string; children: ReactNode }) {
  const { t } = useAppTranslation('shell');
  const view = useEntitlementsView();
  const { mode, via } = useActingContext();
  const canSettings = usePermission('settings.view');
  const clientSide = via?.scopeType === 'company' || via?.scopeType === 'platform';
  const canOpenBilling = mode === 'company' && clientSide && canSettings;
  const manages = mode === 'practice' || canOpenBilling;
  const feature = planFeatureForPath(path);
  const billingLink =
    canOpenBilling && path !== BILLING_PATH ? (
      <Link to={BILLING_PATH} className="font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {t('plan.open')}
      </Link>
    ) : null;
  const ask = t(view?.managedBy === 'partner' ? 'plan.askPartner' : 'plan.askOwner');

  if (feature && !canOpenFeature(view, feature)) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <EmptyState icon={Lock} title={t('plan.title')} description={canOpenBilling && view?.managedBy !== 'partner' ? t('plan.body') : ask} action={billingLink ?? undefined} />
      </div>
    );
  }
  const notice = planNotice(view, path, manages);
  if (!notice || path === BILLING_PATH) return children;
  return (
    <div className="flex flex-col gap-4">
      <Alert tone={notice.tone} title={t(`plan.${notice.key}`, { date: notice.date ? formatDate(notice.date) : '' })} {...(billingLink ? { description: billingLink } : manages ? {} : { description: ask })} />
      {children}
    </div>
  );
}
