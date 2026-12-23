import type { PlatformAnalyticsOverviewView } from '@books/shared';
import { Building2, Handshake, Landmark, Users } from 'lucide-react';

import { formatCount } from './format.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { StatCard } from '../../../shared/ui/index.js';

interface Props {
  data: PlatformAnalyticsOverviewView | undefined;
}

/**
 * The stat row (T-2721 D1). Partners shows for platform scope only. No tile links to a list: the matching admin routes are
 * still "coming soon" pages, so a link would lead nowhere (D1: link only when the route is available).
 */
export function OverviewStats({ data }: Props) {
  const { t, i18n } = useAppTranslation('dashboard');
  const n = (value: number) => formatCount(value, i18n.language);
  const loading = data === undefined;
  const dash = '—';

  return (
    <section aria-label={t('stats.label')} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {loading || data.partners !== null ? (
        <StatCard tone="primary"
          label={t('stats.partners.label')}
          icon={Handshake}
          loading={loading}
          value={data?.partners ? n(data.partners.total) : dash}
          description={data?.partners ? t('stats.partners.sub', { active: n(data.partners.active) }) : ''}
        />
      ) : null}
      <StatCard tone="info"
        label={t('stats.caFirms.label')}
        icon={Landmark}
        loading={loading}
        value={data ? n(data.caFirms.total) : dash}
        description={data ? t('stats.caFirms.sub', { active: n(data.caFirms.active) }) : ''}
      />
      <StatCard tone="success"
        label={t('stats.companies.label')}
        icon={Building2}
        loading={loading}
        value={data ? n(data.companies.total) : dash}
        description={
          data ? t('stats.companies.sub', { active: n(data.companies.active), suspended: n(data.companies.suspended), closed: n(data.companies.closed) }) : ''
        }
      />
      <StatCard tone="warning"
        label={t('stats.users.label')}
        icon={Users}
        loading={loading}
        value={data ? n(data.users.total) : dash}
        description={
          data ? t('stats.users.sub', { active: n(data.users.active), invited: n(data.users.invited), signedIn: n(data.users.signedInLast30d) }) : ''
        }
      />
    </section>
  );
}
