import { Users } from 'lucide-react';
import { Link } from 'react-router-dom';

import { ExploreGrid } from './ExploreGrid.js';
import { firstNameOf, greetingPart, visibleLeafIds } from './homeModel.js';
import { ClientHealthCard } from './practice/ClientHealthCard.js';
import { GstStatusCard } from './practice/GstStatusCard.js';
import { PracticeRequestsCard } from './practice/PracticeRequestsCard.js';
import { ReviewAgeingChart } from './practice/ReviewAgeingChart.js';
import { OverSlaTile, WaitingReviewTile } from './practice/ReviewSlaCard.js';
import { PracticeNoticesCard } from './WatchCards.js';
import { usePracticeDashboard } from '../../entities/dashboard/index.js';
import { useEngagements } from '../../entities/engagement/index.js';
import { useFirmId } from '../../entities/review-queue/index.js';
import { ChooseCardsButton } from '../../features/choose-dashboard-cards/index.js';
import { useMyScopes } from '../../features/switch-acting-context/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Button, PageHeader, StatCard } from '../../shared/ui/index.js';
import { useVisibleNav } from '../../widgets/app-shell/index.js';
import { DashboardCards } from '../../widgets/dashboard-charts/index.js';

const CLIENTS_LEAF = 'practiceClients' as const;
const REVIEW_LEAF = 'practiceReview' as const;
const GST_LEAF = 'practiceGst' as const;

function ClientsCard({ firmId }: { firmId: string }) {
  const { t } = useAppTranslation('dashboard');
  const clients = useEngagements(firmId, { status: 'active', page: 1, pageSize: 1 });
  if (clients.isError) {
    return <LoadFailed label={t('practice.clients.label')} onRetry={() => void clients.refetch()} />;
  }
  return (
    <StatCard
      label={t('practice.clients.label')}
      icon={Users}
      description={t('practice.clients.hint')}
      value={clients.data ? clients.data.total : '—'}
      loading={!clients.data}
      href="/practice/clients"
      linkComponent={Link}
    />
  );
}

function LoadFailed({ label, onRetry }: { label: string; onRetry: () => void }) {
  const { t } = useAppTranslation('dashboard');
  return (
    <div className="flex flex-col justify-center gap-2 rounded-lg border border-border bg-surface p-5 text-sm text-text-muted shadow-card">
      <span>{t('attention.loadFailed', { label })}</span>
      <Button type="button" size="sm" variant="secondary" className="self-start" onClick={onRetry}>
        {t('attention.retry')}
      </Button>
    </div>
  );
}

/** Practice-mode Home (T-4006 D2): the firm's greeting, client and review counts, and the Practice section. */
export function PracticeHome() {
  const { t } = useAppTranslation('dashboard');
  const user = useSessionStore((state) => state.user);
  const via = useSessionStore((state) => state.via);
  const firmId = useFirmId();
  const scopes = useMyScopes();
  const firmName = scopes.data?.find((scope) => scope.scopeType === 'ca_firm' && scope.scopeId === firmId)?.name ?? via?.name ?? null;
  const sections = useVisibleNav();
  const visible = visibleLeafIds(sections);
  const name = firstNameOf(user?.fullName) || t('greeting.fallback');
  const dashboard = usePracticeDashboard(firmId);
  const practiceSections = sections.filter((section) => section.id === 'practice');

  return (
    <>
      <PageHeader
        title={t(`greeting.${greetingPart(new Date())}`, { name })}
        description={firmName ? `${firmName} · ${t('practice.subtitle')}` : t('practice.subtitle')}
        meta={<span className="text-sm tabular-nums text-text-muted">{formatDate(todayIso())}</span>}
      />
      {firmId === null ? (
        <p className="text-sm text-text-muted">{t('practice.noFirm')}</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:[grid-template-columns:repeat(auto-fit,minmax(12rem,1fr))]">
            {visible.has(CLIENTS_LEAF) ? <ClientsCard firmId={firmId} /> : null}
            {visible.has(REVIEW_LEAF) ? (
              dashboard.isError ? (
                <LoadFailed label={t('practice.dash.tiles.review.label')} onRetry={() => void dashboard.refetch()} />
              ) : (
                <WaitingReviewTile review={dashboard.data?.review} />
              )
            ) : null}
            {visible.has(REVIEW_LEAF) ? (
              dashboard.isError ? (
                <LoadFailed label={t('practice.dash.tiles.overSla.label')} onRetry={() => void dashboard.refetch()} />
              ) : (
                <OverSlaTile review={dashboard.data?.review} />
              )
            ) : null}
            {visible.has(GST_LEAF) ? <GstStatusCard firmId={firmId} /> : null}
            {/* `requests` is null without tasks.view: the tile is not rendered at all (D4). */}
            {dashboard.data?.requests ? <PracticeRequestsCard requests={dashboard.data.requests} /> : null}
          </div>
          <div className="flex justify-end">
            <ChooseCardsButton dashboard="practice" />
          </div>
          <DashboardCards
            dashboard="practice"
            firmId={firmId}
            cards={{
              notices: <PracticeNoticesCard firmId={firmId} />,
              reviewAge: <ReviewAgeingChart review={dashboard.data?.review} isError={dashboard.isError} onRetry={() => void dashboard.refetch()} />,
              clientHealth: (
                <div className="lg:col-span-2">
                  <ClientHealthCard
                    clients={dashboard.data?.clients}
                    showRequests={dashboard.data ? dashboard.data.requests !== null : false}
                    isError={dashboard.isError}
                    onRetry={() => void dashboard.refetch()}
                  />
                </div>
              ),
            }}
          />
        </>
      )}
      <ExploreGrid sections={practiceSections} title={t('practice.sectionsTitle')} description={t('practice.sectionsDescription')} />
    </>
  );
}
