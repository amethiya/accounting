import { emailToLoginId } from '@books/shared';
import type { AdminFirmDetail } from '@books/shared';
import { BookUser, Building2, CalendarCheck, Users, Wallet } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';

import { PlatformOnly } from './PlatformOnly.js';
import { UseBars } from './UseBars.js';
import { StateChip } from '../../entities/billing/index.js';
import { HealthChip, useFirm } from '../../entities/customer/index.js';
import { ChangeFirmStatusButton } from '../../features/change-firm-status/index.js';
import { ApiError } from '../../shared/api/index.js';
import { useListControls } from '../../shared/hooks/useListControls.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatCount } from '../../shared/lib/retention-format.js';
import { Alert, Button, EmptyState, PageContainer, PageHeader, SectionCard, Skeleton, StatCard } from '../../shared/ui/index.js';
import { BusinessTable, LoadFailed, UserTable } from '../../widgets/customer-tables/index.js';

function FirmView({ firm }: { firm: AdminFirmDetail }) {
  const { t, i18n } = useAppTranslation(['customers', 'plans']);
  const canGivePlan = usePermission('plans.edit');
  const businesses = useListControls();
  const team = useListControls();
  const { visible, plan, partner } = firm;
  const partnerStopped = partner !== null && partner.status !== 'active';
  return (
    <PageContainer width="wide">
      <PageHeader
        icon={BookUser}
        title={firm.name}
        description={firm.owner ? t('customers:firm.runBy', { name: firm.owner.fullName, email: emailToLoginId(firm.owner.email) }) : t('customers:firm.subtitle')}
        {...(firm.health ? { meta: <HealthChip health={firm.health} /> } : {})}
        secondaryActions={
          <>
            {partner ? (
              <Button asChild variant="secondary">
                <Link to={`/partners/${partner.id}`}>{t('customers:firm.setup')}</Link>
              </Button>
            ) : null}
            {firm.canChangeStatus && firm.status !== 'closed' ? <ChangeFirmStatusButton firm={firm} /> : null}
          </>
        }
      />
      {firm.status !== 'active' ? <Alert tone="warning" title={t('customers:firm.stoppedNote')} /> : partnerStopped ? <Alert tone="warning" title={t('customers:firm.partnerStoppedNote', { name: partner.name })} /> : null}

      <section aria-label={t('customers:firm.glance')} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard tone="success" icon={Building2} label={t('customers:firm.clients')} value={formatCount(firm.clientCount, i18n.language)} description={t('customers:firm.clientsHint')} />
        <StatCard
          tone="info"
          icon={Users}
          label={t('customers:firm.team')}
          value={formatCount(firm.teamCount, i18n.language)}
          description={firm.pendingInvitations > 0 ? t('customers:firm.pending', { count: firm.pendingInvitations }) : t('customers:firm.teamHint')}
        />
        {visible.activity ? (
          <StatCard tone="primary" icon={CalendarCheck} label={t('customers:firms.lastUsed')} value={firm.lastActiveOn ? formatDate(firm.lastActiveOn) : t('customers:never')} description={t('customers:firm.joined', { date: formatDate(firm.createdAt) })} />
        ) : null}
        {visible.plans ? (
          <StatCard
            tone="warning"
            icon={Wallet}
            label={t('customers:firms.plan')}
            value={plan?.planName ?? t('customers:noPlan')}
            footer={
              plan ? (
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <StateChip state={plan.state} />
                  <Link className="font-medium text-primary hover:underline" to={`/plans/customers/${plan.subscriptionId}`}>
                    {t('customers:firm.openPlan')}
                  </Link>
                </span>
              ) : canGivePlan && partner ? (
                <Link className="font-medium text-primary hover:underline" to="/plans/customers">
                  {t('customers:firm.givePlan')}
                </Link>
              ) : (
                t('customers:firm.noPlanHint')
              )
            }
          />
        ) : null}
      </section>

      {firm.usage ? (
        <SectionCard title={t('customers:firm.usage')} description={t('customers:firm.usageHint')}>
          {firm.usage.length === 0 ? <EmptyState variant="inline" title={t('customers:firm.usageEmpty')} /> : <UseBars rows={firm.usage} limit={8} />}
        </SectionCard>
      ) : null}

      {visible.people ? (
        <SectionCard title={t('customers:firm.people')} description={t('customers:firm.peopleHint')} bodyClassName="flex flex-col gap-3">
          <UserTable list={team} filters={{ firmId: firm.id }} onFirmPage />
        </SectionCard>
      ) : null}

      <SectionCard title={t('customers:firm.businesses')} description={t('customers:firm.businessesHint')} bodyClassName="flex flex-col gap-3">
        <BusinessTable list={businesses} filters={{ firmId: firm.id }} onFirmPage />
      </SectionCard>
    </PageContainer>
  );
}

function Firm() {
  const { firmId = '' } = useParams();
  const { t } = useAppTranslation('customers');
  const query = useFirm(firmId, true);
  if (query.data) return <FirmView key={query.data.id} firm={query.data} />;
  const missing = query.error instanceof ApiError && (query.error.status === 404 || query.error.status === 400);
  return (
    <PageContainer width="wide">
      <PageHeader icon={BookUser} title={t('firms.title')} />
      {missing ? <EmptyState title={t('firm.notFound')} /> : query.isError ? <LoadFailed query={query} /> : <Skeleton className="h-64 w-full" />}
    </PageContainer>
  );
}

/** `/firms/:firmId` (M46): one accounting firm: plan, use, team and the businesses it looks after. Never their books. */
export function FirmPage() {
  const { t } = useAppTranslation('customers');
  return (
    <PlatformOnly permission="company.view" icon={BookUser} title={t('firms.title')}>
      <Firm />
    </PlatformOnly>
  );
}
