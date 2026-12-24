import { COMPANY_STATES, companyEntityType, updateCompanyProfileBody } from '@books/shared';
import type { CompanyProfile, UpdateCompanyProfileBody } from '@books/shared';
import { useMemo, useState } from 'react';

import { useInvalidateCompany } from '../../../entities/company/index.js';
import { SettingsForm } from '../../../entities/company-settings/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { putCompanyProfile } from '../../../shared/api/companyProfile.js';
import { enumLabel, htmlLang, stateName, translateApiError, translateFieldIssue, useCompanyTranslation } from '../../../shared/i18n/index.js';
import { monthOptions } from '../../../shared/lib/monthOptions.js';
import { ConfirmDialog, toast } from '../../../shared/ui/index.js';
import { fillFromGstin, gstinMatchesPan, gstinMatchesState, toFormValues, toPutBody } from '../model/profileForm.js';
import type { ProfileFormValues } from '../model/profileForm.js';

export interface EditCompanyProfileFormProps {
  profile: CompanyProfile;
  /** True once the company has financial years: the start month can no longer change (D5). */
  fyStartLocked: boolean;
}

/** The PRD §4.1 company form for someone holding `company.edit` (T-0706 D1, D2, D5). */
export function EditCompanyProfileForm({ profile, fyStartLocked }: EditCompanyProfileFormProps) {
  const { t, i18n } = useCompanyTranslation();
  const invalidate = useInvalidateCompany();
  /** The change waiting for a yes: bills are already posted under the old state. */
  const [stateChange, setStateChange] = useState<UpdateCompanyProfileBody | null>(null);
  const months = useMemo(() => monthOptions(htmlLang(i18n.language)), [i18n.language]);
  const stateOptions = useMemo(
    () => COMPANY_STATES.map((s) => ({ value: s.code, label: t('company:field.stateCode.option', { code: s.code, name: stateName(t, s.code) }) })),
    [t],
  );

  const stateRule = (_: unknown, values: ProfileFormValues) =>
    gstinMatchesState(values) ? undefined : translateFieldIssue({ code: 'GSTIN_STATE_MISMATCH' }, undefined);
  const panRule = (_: unknown, values: ProfileFormValues) => (gstinMatchesPan(values) ? undefined : t('company:error.gstinPanMismatch'));

  async function save(body: UpdateCompanyProfileBody) {
    try {
      await putCompanyProfile(profile.id, body);
    } catch (error) {
      if (!(error instanceof ApiError && error.reason === 'COMPANY_STATE_CHANGE_UNCONFIRMED')) throw error;
      setStateChange(body);
      return;
    }
    toast({ tone: 'success', title: t('company:toast.saved') });
    await invalidate();
  }

  async function confirmStateChange() {
    if (!stateChange) return;
    try {
      await save({ ...stateChange, confirmStateChange: true });
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    }
    setStateChange(null);
  }

  return (
    <>
    <SettingsForm
      key={profile.updatedAt}
      id="company"
      canEdit
      saveLabel={t('company:action.save')}
      initialValues={toFormValues(profile)}
      derive={fillFromGstin}
      schema={updateCompanyProfileBody}
      toBody={toPutBody}
      onSubmit={save}
      sections={[
        {
          title: t('company:section.identity'),
          fields: [
            { name: 'name', type: 'text', label: t('company:field.name.label'), required: true, autoComplete: 'organization' },
            { name: 'legalName', type: 'text', label: t('company:field.legalName.label') },
            {
              name: 'entityType',
              type: 'select',
              label: t('company:field.entityType.label'),
              options: [{ value: '', label: t('company:field.entityType.none') }, ...companyEntityType.options.map((value) => ({ value, label: enumLabel(t, 'companyEntityType', value) }))],
            },
            {
              name: 'financialYearStartMonth',
              type: 'select',
              label: t('company:field.financialYearStartMonth.label'),
              required: true,
              options: months,
              disabled: fyStartLocked,
              hint: fyStartLocked ? t('company:field.financialYearStartMonth.locked') : undefined,
            },
          ],
        },
        {
          title: t('company:section.tax'),
          fields: [
            { name: 'gstin', type: 'text', label: t('company:field.gstin.label'), uppercase: true, validation: { custom: (_, values) => stateRule(_, values) ?? panRule(_, values) } },
            { name: 'pan', type: 'text', label: t('company:field.pan.label'), uppercase: true, validation: { custom: panRule } },
          ],
        },
        {
          title: t('company:section.address'),
          fields: [
            { name: 'addressLine1', type: 'text', label: t('company:field.addressLine1.label'), required: true, wide: true, autoComplete: 'address-line1' },
            { name: 'addressLine2', type: 'text', label: t('company:field.addressLine2.label'), wide: true, autoComplete: 'address-line2' },
            { name: 'city', type: 'text', label: t('company:field.city.label'), autoComplete: 'address-level2' },
            {
              name: 'stateCode',
              type: 'combobox',
              label: t('company:field.stateCode.label'),
              required: true,
              options: stateOptions,
              placeholder: t('company:field.stateCode.placeholder'),
              validation: { custom: stateRule },
            },
            { name: 'pincode', type: 'text', label: t('company:field.pincode.label'), required: true, inputMode: 'numeric', autoComplete: 'postal-code', validation: { maxLength: 6 } },
          ],
        },
        {
          title: t('company:section.contact'),
          fields: [
            { name: 'phone', type: 'phone', label: t('company:field.phone.label'), required: true, autoComplete: 'tel' },
            { name: 'email', type: 'email', label: t('company:field.email.label'), required: true, autoComplete: 'email' },
          ],
        },
      ]}
    />
      <ConfirmDialog
        open={stateChange !== null}
        onOpenChange={(open) => !open && setStateChange(null)}
        title={t('company:stateChange.title')}
        description={t('company:stateChange.body')}
        confirmLabel={t('company:stateChange.confirm')}
        onConfirm={confirmStateChange}
      />
    </>
  );
}
