import type { ClientHomeView, PortalUploadKind } from '@books/shared';
import { Clock, ListChecks, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { AccessCard } from './AccessCard.js';
import { AccountantCard } from './AccountantCard.js';
import { ActivityFeed } from './ActivityFeed.js';
import { ClientKpiStrip } from './ClientKpiStrip.js';
import { NeedsYouList } from './NeedsYouList.js';
import { useClientHomeModel } from './useClientHome.js';
import { SendPapersDialog } from '../../../features/send-papers/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { StatCard, cn } from '../../../shared/ui/index.js';
import { useVisibleNav } from '../../../widgets/app-shell/index.js';
import { BusinessDashboard } from '../business/BusinessDashboard.js';
import { ExploreGrid } from '../ExploreGrid.js';
import { HomeCashBank } from '../HomeCashBank.js';
import { HomeHeader } from '../HomeHeader.js';
import { visibleLeafIds } from '../homeModel.js';
import { SendAgainCard } from '../portal/SendAgainCard.js';
import { SendPapersCard } from '../portal/SendPapersCard.js';
import { useCanViewCashBank } from '../useCanViewCashBank.js';

/**
 * The client's own home (T-1814 D1, D2): shown to a company user of a firm-managed company. Who the accountant is,
 * what needs the client, what is with the accountant, what the accountant did, and who has access. Every figure comes
 * from `GET /client-portal/home`; a section the server withheld (no keys) is simply absent, never zero.
 */
export function ClientHome({ home }: { home: ClientHomeView }) {
  const { t } = useAppTranslation('dashboard');
  const sections = useVisibleNav();
  const visible = visibleLeafIds(sections);
  const model = useClientHomeModel(home);
  const canViewUsers = usePermission('users.view');
  const canViewCash = useCanViewCashBank();
  const canSend = usePermission('portal.create');
  const [sending, setSending] = useState<{ kind: PortalUploadKind; period?: string } | null>(null);
  const hasSubmissions = visible.has('submissions');
  const hasRequests = visible.has('requests');

  const fmt = (n: number | null) => (n === null ? '—' : new Intl.NumberFormat('en-IN').format(n));
  const needsHref = hasSubmissions && (home.submissions?.returned ?? 0) > 0 ? '/submissions?tab=returned' : hasRequests ? '/requests' : hasSubmissions ? '/submissions' : undefined;
  const SUBMITTED_HREF = '/submissions?tab=submitted';
  const POSTED_HREF = '/submissions?tab=posted';
  const linkProps = (href: string | undefined) => (href ? { href, linkComponent: Link } : {});

  return (
    <>
      <HomeHeader visibleLeaves={visible} />
      {canSend ? (
        <>
          <SendPapersCard accountant={model.firmName} onPick={(kind) => setSending({ kind })} />
          <SendAgainCard onSend={(kind, period) => setSending({ kind, period })} />
          <SendPapersDialog open={sending !== null} onOpenChange={(open) => !open && setSending(null)} kind={sending?.kind} period={sending?.period} accountant={model.firmName} />
        </>
      ) : null}
      <ClientKpiStrip />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-12">
          <StatCard tone="warning"
            label={t('client.stats.needsYou.label')}
            icon={ListChecks}
            description={t('client.stats.needsYou.hint')}
            value={fmt(model.needsYou)}
            className={cn((model.needsYou ?? 0) > 0 && 'border-warning bg-warning-subtle')}
            {...linkProps(needsHref)}
          />
          <StatCard tone="info"
            label={t('client.stats.withAccountant.label')}
            icon={Clock}
            description={t('client.stats.withAccountant.hint', { firm: model.firmName })}
            value={fmt(model.withAccountant)}
            {...linkProps(hasSubmissions ? SUBMITTED_HREF : undefined)}
          />
          <StatCard tone="success"
            label={t('client.stats.posted.label')}
            icon={ShieldCheck}
            description={t('client.stats.posted.hint')}
            value={fmt(model.posted)}
            {...linkProps(hasSubmissions ? POSTED_HREF : undefined)}
          />
        </div>
        <div className="lg:col-span-4">
          <AccountantCard firmName={model.firmName} reviewPolicy={home.context.reviewPolicy} />
        </div>
        <div className="lg:col-span-8">
          <NeedsYouList items={model.items} showSubmissions={hasSubmissions} showRequests={hasRequests} />
        </div>
        <div className="lg:col-span-12">
          <ActivityFeed items={home.activity} />
        </div>
        {canViewUsers ? (
          <div className={cn('lg:col-span-12', canViewCash && 'xl:col-span-5')}>
            <AccessCard />
          </div>
        ) : null}
        {canViewCash ? (
          <div className={cn('lg:col-span-12', canViewUsers && 'xl:col-span-7')}>
            <HomeCashBank />
          </div>
        ) : null}
      </div>
      <BusinessDashboard showTiles={false} />
      <ExploreGrid sections={sections} />
    </>
  );
}
