import type { PartnerDetail } from '@books/shared';
import { Building2, CheckCircle2, Circle, Handshake, Plus } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';

import { PartnerStatusChip, useInvalidatePartners, usePartnerDetail } from '../../entities/partner/index.js';
import { BulkAddClientsDrawer } from '../../features/bulk-add-clients/index.js';
import { ClientRolesCard } from '../../features/edit-client-roles/index.js';
import { PartnerStatusButton, RenamePartnerDialog } from '../../features/edit-partner/index.js';
import { PartnerDomainCard } from '../../features/partner-domain/index.js';
import { ApiError, partnerTeam } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Alert, Button, CardSkeleton, DescriptionList, EmptyState, PageContainer, PageHeader, SectionCard } from '../../shared/ui/index.js';
import { PeopleCard } from '../../widgets/people/index.js';

function SetupStep({ done, title, hint, action }: { done: boolean; title: string; hint: string; action?: ReactNode }) {
  const { t } = useAppTranslation('partners');
  const Icon = done ? CheckCircle2 : Circle;
  return (
    <li className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
      <Icon className={done ? 'h-5 w-5 shrink-0 text-success' : 'h-5 w-5 shrink-0 text-text-subtle'} role="img" aria-label={done ? t('setup.done') : t('setup.todo')} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-text">{title}</span>
        {done ? null : <span className="block text-xs text-text-muted">{hint}</span>}
      </span>
      {done ? null : action}
    </li>
  );
}

function PartnerView({ partner }: { partner: PartnerDetail }) {
  const { t } = useAppTranslation('partners');
  const canEdit = usePermission('company.edit');
  const canEditBrand = usePermission('branding.edit');
  const canSeeBrand = usePermission('branding.view');
  const canSeePeople = usePermission('users.view');
  const canSeeRoles = usePermission('roles.view');
  const canAddClients = usePermission('company.create') && partner.status === 'active';
  const invalidate = useInvalidatePartners();
  const [renaming, setRenaming] = useState(false);
  const [adding, setAdding] = useState(false);
  const firms = partner.firms.filter((firm) => firm.status === 'active');
  const { setup } = partner;

  const brandLink = partner.brand && canSeeBrand ? `/branding/${partner.brand.id}` : null;
  const addButton =
    canAddClients && firms.length > 0 ? (
      <Button type="button" size="sm" variant="secondary" onClick={() => setAdding(true)}>
        <Plus className="h-4 w-4" aria-hidden="true" />
        {t('clients.open')}
      </Button>
    ) : null;

  return (
    <PageContainer>
      <PageHeader
        icon={Handshake}
        title={partner.name}
        meta={<PartnerStatusChip status={partner.status} />}
        {...(canEdit
          ? {
              secondaryActions: (
                <>
                  <Button type="button" variant="secondary" onClick={() => setRenaming(true)}>
                    {t('rename.action')}
                  </Button>
                  {partner.canChangeStatus ? <PartnerStatusButton partner={partner} /> : null}
                </>
              ),
            }
          : {})}
      />
      {partner.status === 'active' ? null : <Alert tone="warning" title={t(`statusNote.${partner.status}`)} />}

      {setup.ownerJoined && setup.brandCustomised && setup.hasClients ? null : (
        <SectionCard title={t('setup.title')} description={t('setup.description')}>
          <ul className="flex flex-col divide-y divide-border">
            <SetupStep done={setup.ownerJoined} title={t('setup.owner')} hint={t('setup.ownerHint')} />
            <SetupStep
              done={setup.brandCustomised}
              title={t('setup.brand')}
              hint={t('setup.brandHint')}
              action={
                brandLink ? (
                  <Button asChild size="sm" variant="secondary">
                    <Link to={brandLink}>{t('setup.brandAction')}</Link>
                  </Button>
                ) : null
              }
            />
            <SetupStep done={setup.hasClients} title={t('setup.clients')} hint={t('setup.clientsHint')} action={addButton} />
          </ul>
        </SectionCard>
      )}

      <SectionCard title={t('about.title')}>
        <DescriptionList
          items={[
            { label: t('about.address'), value: <a className="break-all text-primary hover:underline" href={partner.portalUrl} target="_blank" rel="noreferrer">{partner.portalUrl}</a> },
            {
              label: t('about.brand'),
              value: brandLink ? <Link className="text-primary hover:underline" to={brandLink}>{partner.brand?.name}</Link> : (partner.brand?.name ?? t('list.noBrand')),
            },
            { label: t('about.clients'), value: t('about.clientCounts', { active: partner.activeClientCount, closed: partner.closedClientCount }) },
            { label: t('list.joined'), value: formatDate(partner.createdAt) },
          ]}
        />
      </SectionCard>

      {canSeeBrand ? <PartnerDomainCard partnerId={partner.id} canEdit={canEditBrand} /> : null}
      {canSeeRoles ? <ClientRolesCard partnerId={partner.id} /> : null}
      {canSeePeople ? (
        <PeopleCard
          team={partnerTeam(partner.id)}
          title={t('people.title')}
          description={t('people.description')}
          removeBody={t('people.removeBody', { partner: partner.name })}
          onChanged={() => void invalidate()}
        />
      ) : null}

      <SectionCard title={t('firms.title')} description={t('firms.description')} {...(addButton ? { actions: addButton } : {})}>
        {partner.firms.length === 0 ? <p className="text-sm text-text-muted">{t('firms.empty')}</p> : null}
        <ul className="flex flex-col divide-y divide-border">
          {partner.firms.map((firm) => (
            <li key={firm.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
              <Building2 className="h-5 w-5 shrink-0 text-text-subtle" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-text">{firm.name}</span>
                {firm.registrationNumber ? <span className="block text-xs text-text-muted">{firm.registrationNumber}</span> : null}
              </span>
              <span className="text-sm text-text-muted">{t('firms.clients', { count: firm.activeClientCount })}</span>
              <PartnerStatusChip status={firm.status} />
            </li>
          ))}
        </ul>
      </SectionCard>

      {renaming ? <RenamePartnerDialog partner={partner} onClose={() => setRenaming(false)} /> : null}
      {adding ? <BulkAddClientsDrawer firms={firms} onClose={() => setAdding(false)} /> : null}
    </PageContainer>
  );
}

/** `/partners/:partnerId` (M44): what is set up, the web address and brand, the people, and the firm's clients. */
export function PartnerDetailPage() {
  const { partnerId = '' } = useParams();
  const { t } = useAppTranslation('partners');
  const canView = usePermission('company.view');
  const query = usePartnerDetail(partnerId, canView);

  if (query.data && canView) return <PartnerView key={query.data.id} partner={query.data} />;
  const notFound = query.error instanceof ApiError && (query.error.status === 404 || query.error.status === 403);
  return (
    <PageContainer>
      <PageHeader icon={Handshake} title={t('title')} />
      {!canView ? (
        <EmptyState title={t('noAccess.title')} description={t('noAccess.description')} />
      ) : notFound ? (
        <EmptyState title={t('notFound.title')} description={t('notFound.description')} />
      ) : query.isError ? (
        <>
          <Alert tone="danger" title={t('loadFailed')} description={translateApiError(query.error)} />
          <div>
            <Button variant="secondary" onClick={() => void query.refetch()}>
              {t('retry')}
            </Button>
          </div>
        </>
      ) : (
        <CardSkeleton className="h-40" />
      )}
    </PageContainer>
  );
}
