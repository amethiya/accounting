import { hasPortalLook } from '@books/shared';
import { Inbox, MessagesSquare } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';

import { BusinessDashboard } from './business/BusinessDashboard.js';
import { ClientHome } from './ClientHome/ClientHome.js';
import { ExploreGrid } from './ExploreGrid.js';
import { HomeCashBank } from './HomeCashBank.js';
import { HomeHeader } from './HomeHeader.js';
import { visibleLeafIds } from './homeModel.js';
import { NeedsAttention } from './NeedsAttention.js';
import { PortalHome } from './portal/PortalHome.js';
import { useClientHomeQuery } from '../../entities/client-request/index.js';
import { PAPERS_PATH, usePapersSummary } from '../../entities/customer-paper/index.js';
import { NothingOpen } from '../../features/switch-acting-context/index.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { PageHeader, PageSkeleton, StatCard } from '../../shared/ui/index.js';
import { useVisibleNav } from '../../widgets/app-shell/index.js';

/**
 * The existing company home (T-4006): Create menu, needs-attention counts, cash and bank, and a guided tour of every
 * area. A practice user inside a client also gets the count of open requests to this client (T-1814 D1).
 */
function StandardHome({ openRequestsToClient }: { openRequestsToClient: number | null }) {
  const { t } = useAppTranslation(['dashboard', 'portal']);
  const sections = useVisibleNav();
  const visible = visibleLeafIds(sections);
  const papers = usePapersSummary(openRequestsToClient !== null && visible.has('papers')).data;
  return (
    <>
      <HomeHeader visibleLeaves={visible} />
      {openRequestsToClient !== null ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label={t('dashboard:client.practiceCard.label')}
            icon={MessagesSquare}
            description={t('dashboard:client.practiceCard.hint')}
            value={openRequestsToClient}
            href="/requests"
            linkComponent={Link}
          />
          {papers ? (
            <StatCard
              tone="info"
              label={t('portal:home.newPapers')}
              icon={Inbox}
              description={t('portal:home.newPapersHint')}
              value={papers.counts.new}
              href={`${PAPERS_PATH}?show=new`}
              linkComponent={Link}
            />
          ) : null}
        </div>
      ) : null}
      <BusinessDashboard />
      <NeedsAttention visibleLeaves={visible} />
      <HomeCashBank />
      <ExploreGrid sections={sections} />
    </>
  );
}

/**
 * Company mode (T-1814 D1): the client home when the signed-in person is on the client side of a firm-managed company,
 * the simple portal home when that person is a customer who does not keep the books, otherwise the existing home unchanged. The home read is skipped without `company.view` (fail closed), and a failed
 * read falls back to the existing home, which needs nothing from it.
 */
function CompanyHome() {
  const canViewCompany = usePermission('company.view');
  const portal = useSessionStore((state) => hasPortalLook((key) => state.permissions.includes(key)));
  const home = useClientHomeQuery({ enabled: canViewCompany });
  if (canViewCompany && home.isLoading) return <PageSkeleton variant="figures" />;
  const data = home.data;
  if (data && data.context.viewerSide === 'client' && data.context.managingFirm !== null) return portal ? <PortalHome home={data} /> : <ClientHome home={data} />;
  const openRequests = data && data.context.viewerSide === 'practice' && data.requests ? data.requests.counts.waitingOnOther : null;
  return <StandardHome openRequestsToClient={openRequests} />;
}

/**
 * Home (`/`, T-4006). Company mode: greeting, Create menu, needs-attention counts, cash and bank,
 * and a guided tour of every area, or the client home for a firm-managed company's own users.
 * Practice mode: the firm's own landing page. Only real data is shown; the old sample KPI tiles and
 * the API health card are gone (health stays in the admin portal).
 */
// The cash and bank chart pulls in the charting library (~0.5 MB), so it loads after the first
// paint of the dashboard rather than with it (T-4219).
const PracticeHome = lazy(() => import('./PracticeHome.js').then((m) => ({ default: m.PracticeHome })));

export function DashboardPage() {
  const { t } = useAppTranslation('dashboard');
  const { mode } = useActingContext();
  if (mode === 'company') return <CompanyHome />;
  if (mode === 'practice') {
    return (
      <Suspense fallback={<PageSkeleton variant="figures" />}>
        <PracticeHome />
      </Suspense>
    );
  }
  return (
    <>
      <PageHeader title={t('title')} />
      <NothingOpen title={t('noContext.title')} description={t('noContext.body')} />
    </>
  );
}
