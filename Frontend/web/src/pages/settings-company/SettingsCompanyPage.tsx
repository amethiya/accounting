import type { CompanyProfile } from '@books/shared';
import { useQuery } from '@tanstack/react-query';

import { EntityTypeLabel, useCompanyProfile } from '../../entities/company/index.js';
import { AgreementCard } from '../../features/ask-ai/index.js';
import { EditCompanyProfileForm } from '../../features/edit-company-profile/index.js';
import { CompanyLogoControl } from '../../features/upload-company-logo/index.js';
import { listFinancialYears } from '../../shared/api/accounting.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { enumLabel, htmlLang, stateName, useCompanyTranslation } from '../../shared/i18n/index.js';
import type { CompanyT } from '../../shared/i18n/index.js';
import {
  Alert,
  ApiErrorState,
  DescriptionList,
  FadeIn,
  PageHeader,
  SectionCard,
  Skeleton,
} from '../../shared/ui/index.js';
import type { DescriptionItem } from '../../shared/ui/index.js';

function focusField(name: string) {
  const element = document.getElementById(`company-${name}`);
  if (!element) return;
  element.scrollIntoView({ block: 'center' });
  element.focus();
}

function CompletenessBanner({ missing }: { missing: string[] }) {
  const { t } = useCompanyTranslation();
  if (missing.length === 0) return null;
  return (
    <FadeIn>
      <Alert
        tone="warning"
        title={t('company:banner.title', { count: missing.length })}
        description={
          <ul className="flex flex-wrap gap-x-3 gap-y-1">
            {missing.map((name) => (
              <li key={name}>
                <button
                  type="button"
                  onClick={() => focusField(name)}
                  className="font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t(`company:field.${name as 'name'}.label`)}
                </button>
              </li>
            ))}
          </ul>
        }
      />
    </FadeIn>
  );
}

function profileItems(t: CompanyT, language: string, profile: CompanyProfile): DescriptionItem[] {
  const dash = <span className="text-text-muted">{t('company:notSet')}</span>;
  const text = (value: string | null) => value ?? dash;
  const month = new Intl.DateTimeFormat(htmlLang(language), { month: 'long' }).format(new Date(2000, profile.financialYearStartMonth - 1, 1));
  return [
    { label: t('company:field.name.label'), value: profile.name },
    { label: t('company:field.legalName.label'), value: text(profile.legalName) },
    { label: t('company:field.entityType.label'), value: <EntityTypeLabel value={profile.entityType} /> },
    { label: t('company:field.financialYearStartMonth.label'), value: month },
    { label: t('company:field.gstin.label'), value: text(profile.gstin) },
    { label: t('company:field.pan.label'), value: text(profile.pan) },
    { label: t('company:field.addressLine1.label'), value: text(profile.addressLine1) },
    { label: t('company:field.addressLine2.label'), value: text(profile.addressLine2) },
    { label: t('company:field.city.label'), value: text(profile.city) },
    {
      label: t('company:field.stateCode.label'),
      value: profile.stateCode ? t('company:field.stateCode.option', { code: profile.stateCode, name: stateName(t, profile.stateCode) }) : dash,
    },
    { label: t('company:field.pincode.label'), value: text(profile.pincode) },
    { label: t('company:field.phone.label'), value: text(profile.phone) },
    { label: t('company:field.email.label'), value: text(profile.email) },
    { label: t('company:field.currency.label'), value: enumLabel(t, 'currency', profile.currency) },
  ];
}

/**
 * Settings, Company profile (T-0706): the PRD §4.1 company form for `company.edit`, a read-only
 * view for `company.view`, a completeness banner and the logo.
 */
export function SettingsCompanyPage() {
  const { t, i18n } = useCompanyTranslation();
  const { context } = useActingContext();
  const companyId = context?.kind === 'company' ? context.companyId : null;
  const canEdit = usePermission('company.edit');
  const canViewBooks = usePermission('accounting.view');
  const query = useCompanyProfile(companyId);
  // D5: once the company has financial years, the start month is locked. Unknown (no access, or still loading) falls back to the server's 409.
  const years = useQuery({
    queryKey: ['company', companyId ?? '', 'financial-years'],
    queryFn: () => listFinancialYears(),
    enabled: companyId !== null && canViewBooks,
    staleTime: 60_000,
  });

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-7 w-1/3" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (query.isError) {
    return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('company:what')} />;
  }
  const profile = query.data;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('company:page.title')} description={t('company:page.description')} />
      <CompletenessBanner missing={profile.completeness.missing} />
      <CompanyLogoControl profile={profile} canEdit={canEdit} />
      <FadeIn>
        {canEdit ? (
          <EditCompanyProfileForm profile={profile} fyStartLocked={(years.data?.length ?? 0) > 0} />
        ) : (
          <SectionCard title={t('company:section.identity')} className="max-w-3xl">
            <DescriptionList items={profileItems(t, i18n.language, profile)} />
          </SectionCard>
        )}
      </FadeIn>
      <AgreementCard className="max-w-3xl" />
    </div>
  );
}
