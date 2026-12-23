import { COMPANY_STATES, companyEntityType, gstinShape } from '@books/shared';
import type { CompanyProfile } from '@books/shared';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { useInvalidateCompany } from '../../../entities/company/index.js';
import { SectionFooter, SettingsFormCard } from '../../../entities/company-settings/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { putCompanyProfile } from '../../../shared/api/companyProfile.js';
import {
  encodeFieldIssue,
  enumLabel,
  htmlLang,
  stateName,
  translateApiError,
  useCompanyTranslation,
  useFieldErrorText,
} from '../../../shared/i18n/index.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Alert, Combobox, ConfirmDialog, FormField, FormGrid, FormSection, Input, Select, toast } from '../../../shared/ui/index.js';
import { GSTIN_PAN_MISMATCH, PROFILE_FIELDS, profileResolver, toFormValues, toPutBody } from '../model/profileForm.js';
import type { ProfileFormValues } from '../model/profileForm.js';

export interface EditCompanyProfileFormProps {
  profile: CompanyProfile;
  /** True once the company has financial years: the start month can no longer change (D5). */
  fyStartLocked: boolean;
}

/**
 * The PRD §4.1 company form for someone holding `company.edit` (T-0706 D1, D2, D5). Validation is
 * the shared Zod schema plus GSTIN-vs-state and GSTIN-vs-PAN checks before submit; the server's
 * 422 lands on the same fields. Typing a GSTIN prefills the state (digits 1-2) and the PAN
 * (characters 3-12) while those are empty.
 */
export function EditCompanyProfileForm({ profile, fyStartLocked }: EditCompanyProfileFormProps) {
  const { t, i18n } = useCompanyTranslation();
  const fieldError = useFieldErrorText();
  const invalidate = useInvalidateCompany();
  const [serverError, setServerError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [stateChange, setStateChange] = useState<ProfileFormValues | null>(null);

  const form = useForm<ProfileFormValues>({ resolver: profileResolver, defaultValues: toFormValues(profile) });
  const { control, register, setValue, getValues, formState } = form;
  const { errors } = formState;

  // A save (or a change elsewhere) brings a new profile: show it, keep nothing stale.
  useEffect(() => {
    form.reset(toFormValues(profile));
  }, [profile, form]);

  const stateOptions = useMemo(
    () => COMPANY_STATES.map((s) => ({ value: s.code, label: t('company:field.stateCode.option', { code: s.code, name: stateName(t, s.code) }) })),
    [t],
  );
  const monthOptions = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(htmlLang(i18n.language), { month: 'long' });
    return Array.from({ length: 12 }, (_, index) => ({ value: String(index + 1), label: formatter.format(new Date(2000, index, 1)) }));
  }, [i18n.language]);
  const entityOptions = [
    { value: 'none', label: t('company:field.entityType.none') },
    ...companyEntityType.options.map((value) => ({ value, label: enumLabel(t, 'companyEntityType', value) })),
  ];

  function handleGstinChange(raw: string) {
    const gstin = raw.toUpperCase();
    setValue('gstin', gstin, { shouldDirty: true, shouldValidate: formState.isSubmitted });
    if (gstin.length === 15 && gstinShape.safeParse(gstin).success) {
      if (getValues('stateCode') === '') setValue('stateCode', gstin.slice(0, 2), { shouldDirty: true });
      if (getValues('pan') === '') setValue('pan', gstin.slice(2, 12), { shouldDirty: true });
    }
  }

  /** The text of a field's error: a code token, the one local marker, or the server's answer for it. */
  function errorText(name: keyof ProfileFormValues): string | undefined {
    const message = errors[name]?.message;
    if (message === GSTIN_PAN_MISMATCH) return t('company:error.gstinPanMismatch');
    const local = fieldError(message);
    if (local) return local;
    if (!serverError) return undefined;
    if (serverError.reason === 'COMPANY_PROFILE_GSTIN_PAN_MISMATCH' && (name === 'gstin' || name === 'pan')) return translateApiError(serverError);
    if (serverError.reason === 'ACCOUNTING_FY_START_LOCKED' && name === 'financialYearStartMonth') return translateApiError(serverError);
    const issue = serverError.fieldIssues?.[name]?.[0];
    return issue ? fieldError(encodeFieldIssue(issue)) : undefined;
  }

  const fieldIssueNames = serverError?.fieldIssues ? Object.keys(serverError.fieldIssues) : [];
  const bannerNeeded =
    serverError !== null &&
    !(serverError.reason === 'ACCOUNTING_FY_START_LOCKED' || serverError.reason === 'COMPANY_PROFILE_GSTIN_PAN_MISMATCH') &&
    !fieldIssueNames.some((name) => (PROFILE_FIELDS as readonly string[]).includes(name));

  async function submit(values: ProfileFormValues, confirmStateChange = false) {
    setBusy(true);
    setServerError(null);
    try {
      await putCompanyProfile(profile.id, { ...toPutBody(values), ...(confirmStateChange ? { confirmStateChange } : {}) });
      toast({ tone: 'success', title: t('company:toast.saved') });
      await invalidate();
    } catch (error) {
      if (error instanceof ApiError && error.reason === 'COMPANY_STATE_CHANGE_UNCONFIRMED') {
        setStateChange(values);
        return;
      }
      setServerError(error instanceof ApiError ? error : null);
      if (!(error instanceof ApiError)) toast({ tone: 'danger', title: translateApiError(error) });
    } finally {
      setBusy(false);
    }
  }

  const onEdit = { onChange: () => setServerError(null) };

  return (
    <SettingsFormCard
      onSubmit={form.handleSubmit((values) => void submit(values))}
      notices={bannerNeeded && serverError ? <Alert tone="danger" title={translateApiError(serverError)} /> : null}
      footer={<SectionFooter busy={busy} readOnly={false} dirty={formState.isDirty} saveLabel={t('company:action.save')} />}
    >

      <FormSection title={t('company:section.identity')}>
        <FormGrid>
          <FormField id="company-name" label={t('company:field.name.label')} required {...withDefined('error', errorText('name'))}>
            {<Input {...register('name', onEdit)} autoComplete="organization" />}
          </FormField>
          <FormField id="company-legalName" label={t('company:field.legalName.label')} {...withDefined('error', errorText('legalName'))}>
            {<Input {...register('legalName', onEdit)} />}
          </FormField>
          <FormField id="company-entityType" label={t('company:field.entityType.label')} {...withDefined('error', errorText('entityType'))}>
            <Controller
              control={control}
              name="entityType"
              render={({ field }) => (
                <Select
                  options={entityOptions}
                  value={field.value === '' ? 'none' : field.value}
                  onValueChange={(v) => field.onChange(v === 'none' ? '' : v)}
                  aria-label={t('company:field.entityType.label')}
                />
              )}
            />
          </FormField>
          <FormField
            id="company-financialYearStartMonth"
            label={t('company:field.financialYearStartMonth.label')}
            required
            {...(fyStartLocked ? { hint: t('company:field.financialYearStartMonth.locked') } : {})}
            {...withDefined('error', errorText('financialYearStartMonth'))}
          >
            <Controller
              control={control}
              name="financialYearStartMonth"
              render={({ field }) => (
                <Select
                  options={monthOptions}
                  value={field.value}
                  disabled={fyStartLocked}
                  onValueChange={field.onChange}
                  aria-label={t('company:field.financialYearStartMonth.label')}
                />
              )}
            />
          </FormField>
        </FormGrid>
      </FormSection>

      <FormSection title={t('company:section.tax')}>
        <FormGrid>
          <FormField id="company-gstin" label={t('company:field.gstin.label')} {...withDefined('error', errorText('gstin'))}>
            <Controller
              control={control}
              name="gstin"
              render={({ field }) => (
                <Input name={field.name} ref={field.ref} value={field.value} onBlur={field.onBlur} onChange={(e) => { setServerError(null); handleGstinChange(e.target.value); }} />
              )}
            />
          </FormField>
          <FormField id="company-pan" label={t('company:field.pan.label')} {...withDefined('error', errorText('pan'))}>
            <Controller
              control={control}
              name="pan"
              render={({ field }) => <Input {...field} onChange={(e) => { setServerError(null); field.onChange(e.target.value.toUpperCase()); }} />}
            />
          </FormField>
        </FormGrid>
      </FormSection>

      <FormSection title={t('company:section.address')}>
        <FormGrid>
          <FormField id="company-addressLine1" label={t('company:field.addressLine1.label')} required className="md:col-span-2" {...withDefined('error', errorText('addressLine1'))}>
            {<Input {...register('addressLine1', onEdit)} autoComplete="address-line1" />}
          </FormField>
          <FormField id="company-addressLine2" label={t('company:field.addressLine2.label')} className="md:col-span-2" {...withDefined('error', errorText('addressLine2'))}>
            {<Input {...register('addressLine2', onEdit)} autoComplete="address-line2" />}
          </FormField>
          <FormField id="company-city" label={t('company:field.city.label')} {...withDefined('error', errorText('city'))}>
            {<Input {...register('city', onEdit)} autoComplete="address-level2" />}
          </FormField>
          <FormField id="company-stateCode" label={t('company:field.stateCode.label')} required {...withDefined('error', errorText('stateCode'))}>
            <Controller
              control={control}
              name="stateCode"
              render={({ field }) => (
                <Combobox
                  aria-label={t('company:field.stateCode.label')}
                  options={stateOptions}
                  value={field.value || null}
                  onValueChange={(v) => { setServerError(null); field.onChange(v ?? ''); }}
                  placeholder={t('company:field.stateCode.placeholder')}
                />
              )}
            />
          </FormField>
          <FormField id="company-pincode" label={t('company:field.pincode.label')} required {...withDefined('error', errorText('pincode'))}>
            {<Input {...register('pincode', onEdit)} inputMode="numeric" autoComplete="postal-code" maxLength={6} />}
          </FormField>
        </FormGrid>
      </FormSection>

      <FormSection title={t('company:section.contact')}>
        <FormGrid>
          <FormField id="company-phone" label={t('company:field.phone.label')} required {...withDefined('error', errorText('phone'))}>
            {<Input {...register('phone', onEdit)} type="tel" inputMode="tel" autoComplete="tel" />}
          </FormField>
          <FormField id="company-email" label={t('company:field.email.label')} required {...withDefined('error', errorText('email'))}>
            {<Input {...register('email', onEdit)} type="email" autoComplete="email" />}
          </FormField>
        </FormGrid>
      </FormSection>

      <ConfirmDialog
        open={stateChange !== null}
        onOpenChange={(open) => !open && setStateChange(null)}
        title={t('company:stateChange.title')}
        description={t('company:stateChange.body')}
        confirmLabel={t('company:stateChange.confirm')}
        onConfirm={async () => {
          if (stateChange) await submit(stateChange, true);
          setStateChange(null);
        }}
      />
    </SettingsFormCard>
  );
}
