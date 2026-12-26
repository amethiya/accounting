import { SettingsSectionFrame } from './SettingsSectionFrame.js';
import { useNumberSeries } from '../../entities/number-series/index.js';
import { EditCompanyFeaturesForm } from '../../features/edit-company-features/index.js';
import { EditCompanyLanguageForm } from '../../features/edit-company-language/index.js';
import { EditDocumentDefaultsForm } from '../../features/edit-document-defaults/index.js';
import { EditEntryRulesForm } from '../../features/edit-entry-rules/index.js';
import { EditNumberSeries } from '../../features/edit-number-series/index.js';
import { EditPrintSettingsForm } from '../../features/edit-print-settings/index.js';
import { EditReviewPolicyForm } from '../../features/edit-review-policy/index.js';
import { EditSignature } from '../../features/edit-signature/index.js';
import { EditValuationMethod } from '../../features/edit-valuation-method/index.js';
import { ManageApprovalRules } from '../../features/manage-approval-rules/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useInventoryTranslation, useSettingsTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, FadeIn, PageHeader, ScrollTarget, Skeleton } from '../../shared/ui/index.js';

/** Settings, Documents and defaults (T-0903 D5). */
export function SettingsDocumentsPage() {
  const { t } = useSettingsTranslation();
  return (
    <SettingsSectionFrame title={t('settings:documents.title')} description={t('settings:documents.description')}>
      {(settings, canEdit) => <EditDocumentDefaultsForm settings={settings} canEdit={canEdit} />}
    </SettingsSectionFrame>
  );
}

/** Settings, Entry rules (T-6502). */
export function SettingsEntryRulesPage() {
  const { t } = useSettingsTranslation();
  return (
    <SettingsSectionFrame title={t('settings:entryRules.title')} description={t('settings:entryRules.description')}>
      {(settings, canEdit) => <EditEntryRulesForm settings={settings} canEdit={canEdit} />}
    </SettingsSectionFrame>
  );
}

/** Settings, Printing (T-0903 D6). */
export function SettingsPrintPage() {
  const { t } = useSettingsTranslation();
  return (
    <SettingsSectionFrame title={t('settings:print.title')} description={t('settings:print.description')}>
      {(settings, canEdit) => (
        <div className="flex flex-col gap-6">
          <EditPrintSettingsForm settings={settings} canEdit={canEdit} />
          <ScrollTarget name="signature">
            <EditSignature canEdit={canEdit} />
          </ScrollTarget>
        </div>
      )}
    </SettingsSectionFrame>
  );
}

/** Settings, Review (T-0903 D3). */
export function SettingsReviewPage() {
  const { t } = useSettingsTranslation();
  return (
    <SettingsSectionFrame title={t('settings:review.title')} description={t('settings:review.description')}>
      {(settings, canEdit) => <EditReviewPolicyForm settings={settings} canEdit={canEdit} />}
    </SettingsSectionFrame>
  );
}

/** Settings, Approval rules (M20). */
export function SettingsApprovalRulesPage() {
  const { t } = useSettingsTranslation();
  const canEdit = usePermission('settings.edit');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('settings:approvals.title')} description={t('settings:approvals.description')} />
      <ManageApprovalRules canEdit={canEdit} />
    </div>
  );
}

/** Settings, Features. */
export function SettingsFeaturesPage() {
  const { t } = useSettingsTranslation();
  return (
    <SettingsSectionFrame title={t('settings:features.title')} description={t('settings:features.description')}>
      {(settings, canEdit) => <EditCompanyFeaturesForm settings={settings} canEdit={canEdit} />}
    </SettingsSectionFrame>
  );
}

/** Settings, Language (T-0903 D7). */
export function SettingsLanguagePage() {
  const { t } = useSettingsTranslation();
  return (
    <SettingsSectionFrame title={t('settings:language.title')} description={t('settings:language.description')}>
      {(settings, canEdit) => <EditCompanyLanguageForm settings={settings} canEdit={canEdit} />}
    </SettingsSectionFrame>
  );
}

/** Settings, Numbering (T-0903 D4): reads the number-series view, not `GET /settings`. */
export function SettingsNumberingPage() {
  const { t } = useSettingsTranslation();
  const query = useNumberSeries();
  const canEdit = usePermission('settings.edit');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('settings:numberSeries.title')} description={t('settings:numberSeries.description')} />
      {query.isPending ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-7 w-1/3" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('settings:numberSeries.what')} />
      ) : (
        <FadeIn>
          <EditNumberSeries data={query.data} canEdit={canEdit} />
        </FadeIn>
      )}
    </div>
  );
}

/** Settings, Inventory (T-1207 D6): the valuation method per financial year. Read-only without `settings.edit`. */
export function SettingsInventoryPage() {
  const { t } = useInventoryTranslation();
  const canEdit = usePermission('settings.edit');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('inventory:valuation.title')} description={t('inventory:valuation.description')} />
      <EditValuationMethod canEdit={canEdit} />
    </div>
  );
}
