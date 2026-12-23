import { PARTY_STATES, gstinShape } from '@books/shared';
import type { PartyResponse, PartyType } from '@books/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import { DuplicateGstinNotice } from './DuplicateGstinNotice.js';
import { useCreateMaster, useUpdateMaster } from '../../../entities/master/index.js';
import { partyTypeOptions } from '../../../entities/party/index.js';
import { enumLabel, stateName, useFieldErrorText, useMastersTranslation } from '../../../shared/i18n/index.js';
import { applyApiError } from '../../../shared/lib/api-errors.js';
import { pickDirtyFields } from '../../../shared/lib/dirty-fields.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import {
  Alert,
  Button,
  Combobox,
  ConfirmDialog,
  DecimalField,
  FormActions,
  FormField,
  FormGrid,
  FormSection,
  Input,
  MoneyField,
  SegmentedControl,
  toast,
} from '../../../shared/ui/index.js';
import type { PartyFormValues } from '../model/schema.js';
import { blankPartyFormValues, buildPartyFormSchema, partyCreatePayload, partyToFormValues, partyUpdatePayload } from '../model/schema.js';

export interface PartyFormProps {
  mode: 'create' | 'edit';
  party?: PartyResponse;
  /** Which tab the "New …" action was opened from — pre-selects (but never locks) the Customer/Supplier/Both choice. */
  defaultPartyType: PartyType;
  onSaved: (party: PartyResponse) => void;
  onCancel: () => void;
}

/** Create/edit form for a Customer, Supplier or Both party (T-0311 WP-E1). Shared by `pages/masters/CustomersPage` and `SuppliersPage`. */
export function PartyForm({ mode, party, defaultPartyType, onSaved, onCancel }: PartyFormProps) {
  const { t } = useMastersTranslation();
  const fieldError = useFieldErrorText();
  const [banner, setBanner] = useState<string | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const createMutation = useCreateMaster('parties');
  const updateMutation = useUpdateMaster('parties');
  const submitting = createMutation.isPending || updateMutation.isPending;

  const {
    control,
    handleSubmit,
    setError,
    setValue,
    getValues,
    formState: { errors, isDirty, dirtyFields },
  } = useForm<PartyFormValues>({
    resolver: zodResolver(buildPartyFormSchema(mode)),
    defaultValues: party ? partyToFormValues(party) : blankPartyFormValues(defaultPartyType),
  });

  const watchedPartyType = useWatch({ control, name: 'partyType' });
  const watchedGstin = useWatch({ control, name: 'gstin' });
  const partyTypeOptionList = useMemo(() => partyTypeOptions(t), [t]);
  const stateOptions = useMemo(
    () => PARTY_STATES.map((s) => ({ value: s.code, label: t('masters:party.field.stateCode.option', { code: s.code, name: stateName(t, s.code) }) })),
    [t],
  );
  const drCrOptions = useMemo(
    () => [
      { value: 'dr', label: enumLabel(t, 'drCr', 'dr') },
      { value: 'cr', label: enumLabel(t, 'drCr', 'cr') },
    ],
    [t],
  );

  /** GSTIN -> state prefill (T-0311 WP-E1): once a valid-*format* GSTIN is typed and `stateCode` is still empty, fill it from the GSTIN's first two characters. Never overwrites a state the user already picked — the mismatch is flagged by the schema instead. */
  function handleGstinChange(raw: string) {
    const gstin = raw.toUpperCase();
    setValue('gstin', gstin, { shouldDirty: true, shouldValidate: true });
    if (gstin.length === 15 && gstinShape.safeParse(gstin).success && getValues('stateCode') === '') {
      setValue('stateCode', gstin.slice(0, 2), { shouldDirty: true, shouldValidate: true });
    }
  }

  async function onSubmit(values: PartyFormValues) {
    setBanner(null);
    try {
      if (mode === 'create') {
        const created = await createMutation.mutateAsync(partyCreatePayload(values));
        toast({ tone: 'success', title: t('masters:common.toast.created', { name: created.name }) });
        onSaved(created);
        return;
      }

      const fullPatch = partyUpdatePayload(values);
      const patch = pickDirtyFields(fullPatch as Record<string, unknown>, dirtyFields as Record<string, unknown>);
      if (Object.keys(patch).length === 0) {
        onCancel();
        return;
      }
      const updated = await updateMutation.mutateAsync({ id: party?.id ?? '', patch });
      toast({ tone: 'success', title: t('masters:common.toast.updated', { name: updated.name }) });
      onSaved(updated);
    } catch (error) {
      const knownFields = [
        'name',
        'partyType',
        'legalName',
        'gstin',
        'pan',
        'stateCode',
        'phone',
        'email',
        'addressLine1',
        'addressLine2',
        'city',
        'pincode',
        'openingBalance',
        'openingDrCr',
        'creditDays',
        'creditLimit',
      ] as const;
      const result = applyApiError(error, setError, knownFields);
      if (result.notFound) {
        toast({ tone: 'danger', title: t('masters:common.detail.recordGone') });
        onCancel();
        return;
      }
      setBanner(result.banner);
    }
  }

  function handleCancel() {
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onCancel();
  }

  return (
    <form
      id="party-form"
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        void handleSubmit(onSubmit)(e);
      }}
    >
      <fieldset disabled={submitting} className="flex flex-col gap-0">
        {banner ? <Alert tone="danger" title={banner} className="mb-4" /> : null}

        <FormSection title={t('masters:party.form.section.basic')}>
          <FormGrid>
            <FormField label={t('masters:party.field.name.label')} required {...withDefined('error', fieldError(errors.name?.message))}>
              <Controller name="name" control={control} render={({ field }) => <Input {...field} />} />
            </FormField>
            <FormField label={t('masters:party.field.partyType.label')} required {...withDefined('error', fieldError(errors.partyType?.message))}>
              <Controller
                name="partyType"
                control={control}
                render={({ field }) => (
                  <SegmentedControl
                    aria-label={t('masters:party.field.partyType.ariaLabel')}
                    options={partyTypeOptionList}
                    value={field.value}
                    onValueChange={(v) => field.onChange(v)}
                  />
                )}
              />
            </FormField>
            <FormField label={t('masters:party.field.legalName.label')} {...withDefined('error', fieldError(errors.legalName?.message))}>
              <Controller name="legalName" control={control} render={({ field }) => <Input {...field} />} />
            </FormField>
          </FormGrid>
        </FormSection>

        <FormSection title={t('masters:party.form.section.tax')}>
          <FormGrid>
            <FormField label={t('masters:party.field.gstin.label')} {...withDefined('error', fieldError(errors.gstin?.message))}>
              <Controller
                name="gstin"
                control={control}
                render={({ field }) => (
                  <Input
                    name={field.name}
                    ref={field.ref}
                    value={field.value}
                    onBlur={field.onBlur}
                    onChange={(e) => handleGstinChange(e.target.value)}
                  />
                )}
              />
            </FormField>
            <FormField label={t('masters:party.field.pan.label')} {...withDefined('error', fieldError(errors.pan?.message))}>
              <Controller
                name="pan"
                control={control}
                render={({ field }) => (
                  <Input {...field} onChange={(e) => field.onChange(e.target.value.toUpperCase())} />
                )}
              />
            </FormField>
            <FormField label={t('masters:party.field.stateCode.label')} required {...withDefined('error', fieldError(errors.stateCode?.message))}>
              <Controller
                name="stateCode"
                control={control}
                render={({ field }) => (
                  <Combobox
                    aria-label={t('masters:party.field.stateCode.label')}
                    options={stateOptions}
                    value={field.value || null}
                    onValueChange={(v) => field.onChange(v ?? '')}
                    placeholder={t('masters:party.field.stateCode.placeholder')}
                  />
                )}
              />
            </FormField>
          </FormGrid>
          <DuplicateGstinNotice gstin={watchedGstin} partyId={party?.id} />
        </FormSection>

        <FormSection title={t('masters:party.form.section.address')}>
          <FormGrid>
            <FormField label={t('masters:party.field.addressLine1.label')} {...withDefined('error', fieldError(errors.addressLine1?.message))}>
              <Controller name="addressLine1" control={control} render={({ field }) => <Input {...field} />} />
            </FormField>
            <FormField label={t('masters:party.field.addressLine2.label')} {...withDefined('error', fieldError(errors.addressLine2?.message))}>
              <Controller name="addressLine2" control={control} render={({ field }) => <Input {...field} />} />
            </FormField>
            <FormField label={t('masters:party.field.city.label')} {...withDefined('error', fieldError(errors.city?.message))}>
              <Controller name="city" control={control} render={({ field }) => <Input {...field} />} />
            </FormField>
            <FormField label={t('masters:party.field.pincode.label')} {...withDefined('error', fieldError(errors.pincode?.message))}>
              <Controller name="pincode" control={control} render={({ field }) => <Input {...field} inputMode="numeric" />} />
            </FormField>
          </FormGrid>
        </FormSection>

        <FormSection title={t('masters:party.form.section.contact')}>
          <FormGrid>
            <FormField label={t('masters:party.field.phone.label')} {...withDefined('error', fieldError(errors.phone?.message))}>
              <Controller name="phone" control={control} render={({ field }) => <Input {...field} type="tel" inputMode="tel" />} />
            </FormField>
            <FormField label={t('masters:party.field.email.label')} {...withDefined('error', fieldError(errors.email?.message))}>
              <Controller name="email" control={control} render={({ field }) => <Input {...field} type="email" />} />
            </FormField>
          </FormGrid>
        </FormSection>

        <FormSection title={t('masters:party.form.section.accounting')}>
          <FormGrid>
            <FormField label={t('masters:party.field.openingBalance.label')} {...withDefined('error', fieldError(errors.openingBalance?.message))}>
              <Controller
                name="openingBalance"
                control={control}
                render={({ field }) => <MoneyField {...field} />}
              />
            </FormField>
            <FormField label={t('masters:party.field.openingDrCr.label')} {...withDefined('error', fieldError(errors.openingDrCr?.message))}>
              <Controller
                name="openingDrCr"
                control={control}
                render={({ field }) => (
                  <SegmentedControl
                    aria-label={t('masters:party.field.openingDrCr.ariaLabel')}
                    options={drCrOptions}
                    value={field.value}
                    onValueChange={(v) => field.onChange(v)}
                  />
                )}
              />
            </FormField>
            <FormField label={t('masters:party.field.creditDays.label')} {...withDefined('error', fieldError(errors.creditDays?.message))}>
              <Controller name="creditDays" control={control} render={({ field }) => <Input {...field} inputMode="numeric" />} />
            </FormField>
            {watchedPartyType !== 'supplier' ? (
              <FormField
                label={t('masters:party.form.creditLimit.label')}
                hint={t('masters:party.form.creditLimit.hint')}
                {...withDefined('error', fieldError(errors.creditLimit?.message))}
              >
                <Controller name="creditLimit" control={control} render={({ field }) => (
                    <DecimalField
                      {...field}
                      maxDp={2}
                      padTo={2}
                      prefix="₹"
                      preview={(v) => {
                        if (v === '') return null;
                        try {
                          return formatMoney(v);
                        } catch {
                          return null;
                        }
                      }}
                    />
                  )} />
              </FormField>
            ) : null}
          </FormGrid>
        </FormSection>
      </fieldset>

      <FormActions
        className="-mx-4 -mb-4 mt-2 sm:-mx-6"
        start={
          <Button type="button" variant="secondary" onClick={handleCancel} disabled={submitting}>
          {t('common:actions.cancel')}
        </Button>
        }
        end={
          <Button type="submit" loading={submitting}>
          {t('common:actions.save')}
        </Button>
        }
      />

      <ConfirmDialog
        open={confirmDiscardOpen}
        onOpenChange={setConfirmDiscardOpen}
        title={t('masters:common.discard.title')}
        description={t('masters:common.discard.body')}
        confirmLabel={t('common:actions.discard')}
        tone="danger"
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          onCancel();
        }}
      />
    </form>
  );
}
