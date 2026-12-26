import { PARTY_STATES, gstinShape } from '@books/shared';
import type { PartyResponse, PartyType } from '@books/shared';
import { useMemo } from 'react';

import { DuplicateGstinNotice } from './DuplicateGstinNotice.js';
import { useCreateMaster, useUpdateMaster } from '../../../entities/master/index.js';
import { partyTypeOptions } from '../../../entities/party/index.js';
import { useSaveRecord } from '../../../shared/hooks/useSaveRecord.js';
import { enumLabel, stateName, useMastersTranslation } from '../../../shared/i18n/index.js';
import { Form, asTyped } from '../../../shared/ui/index.js';
import type { PartyFormValues } from '../model/schema.js';
import { blankPartyFormValues, buildPartyFormSchema, partyCreatePayload, partyToFormValues, partyUpdatePayload } from '../model/schema.js';

export interface PartyFormProps {
  mode: 'create' | 'edit';
  party?: PartyResponse;
  /** Which tab the "New …" action was opened from: pre-selects (but never locks) the Customer/Supplier/Both choice. */
  defaultPartyType: PartyType;
  onSaved: (party: PartyResponse) => void;
  onCancel: () => void;
}

/** A GSTIN starts with its state's code: fill the state from it, but never over one the person picked (the schema flags a mismatch). */
function fillStateFromGstin(patch: Partial<PartyFormValues>, values: PartyFormValues): Partial<PartyFormValues> {
  if (!patch.gstin || values.stateCode !== '' || !gstinShape.safeParse(patch.gstin).success) return patch;
  return { ...patch, stateCode: patch.gstin.slice(0, 2) };
}

/** Create/edit form for a Customer, Supplier or Both party (T-0311 WP-E1). Shared by `pages/masters/CustomersPage` and `SuppliersPage`. */
export function PartyForm({ mode, party, defaultPartyType, onSaved, onCancel }: PartyFormProps) {
  const { t } = useMastersTranslation();
  const create = useCreateMaster('parties');
  const update = useUpdateMaster('parties');
  const save = useSaveRecord<PartyFormValues, PartyResponse>({
    record: party,
    create: (values) => create.mutateAsync(partyCreatePayload(values)),
    patchOf: partyUpdatePayload,
    update: (id, patch) => update.mutateAsync({ id, patch }),
    nameOf: (saved) => saved.name,
    onSaved,
    onCancel,
  });
  const stateOptions = useMemo(
    () => PARTY_STATES.map((s) => ({ value: s.code, label: t('masters:party.field.stateCode.option', { code: s.code, name: stateName(t, s.code) }) })),
    [t],
  );

  return (
    <Form
      id="party-form"
      actions="bar"
      initialValues={party ? partyToFormValues(party) : blankPartyFormValues(defaultPartyType)}
      schema={buildPartyFormSchema(mode)}
      toBody={asTyped}
      onSubmit={save}
      onCancel={onCancel}
      derive={fillStateFromGstin}
      sections={[
        {
          title: t('masters:party.form.section.basic'),
          fields: [
            { name: 'name', type: 'text', label: t('masters:party.field.name.label'), required: true },
            { name: 'partyType', type: 'segmented', label: t('masters:party.field.partyType.label'), required: true, options: partyTypeOptions(t) },
            { name: 'legalName', type: 'text', label: t('masters:party.field.legalName.label') },
            { name: 'alias', type: 'text', label: t('masters:party.field.alias.label'), hint: t('masters:party.field.alias.hint') },
          ],
        },
        {
          title: t('masters:party.form.section.tax'),
          fields: [
            { name: 'gstin', type: 'text', label: t('masters:party.field.gstin.label'), uppercase: true },
            { name: 'pan', type: 'text', label: t('masters:party.field.pan.label'), uppercase: true },
            { name: 'stateCode', type: 'combobox', label: t('masters:party.field.stateCode.label'), required: true, options: stateOptions, placeholder: t('masters:party.field.stateCode.placeholder') },
            { name: 'udyamNumber', type: 'text', label: t('masters:party.field.udyamNumber.label'), hint: t('masters:party.field.udyamNumber.hint'), uppercase: true },
            { name: 'cin', type: 'text', label: t('masters:party.field.cin.label'), hint: t('masters:party.field.cin.hint'), uppercase: true },
            { name: 'uin', type: 'text', label: t('masters:party.field.uin.label'), hint: t('masters:party.field.uin.hint'), uppercase: true },
          ],
          content: ({ values }) => <DuplicateGstinNotice gstin={values.gstin} partyId={party?.id} />,
        },
        {
          title: t('masters:party.form.section.address'),
          fields: [
            { name: 'addressLine1', type: 'text', label: t('masters:party.field.addressLine1.label') },
            { name: 'addressLine2', type: 'text', label: t('masters:party.field.addressLine2.label') },
            { name: 'city', type: 'text', label: t('masters:party.field.city.label') },
            { name: 'pincode', type: 'text', label: t('masters:party.field.pincode.label'), inputMode: 'numeric' },
          ],
        },
        {
          title: t('masters:party.form.section.contact'),
          fields: [
            { name: 'phone', type: 'phone', label: t('masters:party.field.phone.label') },
            { name: 'email', type: 'email', label: t('masters:party.field.email.label') },
          ],
        },
        {
          title: t('masters:party.form.section.bank'),
          fields: [
            { name: 'bankName', type: 'text', label: t('masters:party.field.bankName.label') },
            { name: 'bankAccountNumber', type: 'text', label: t('masters:party.field.bankAccountNumber.label'), inputMode: 'numeric' },
            { name: 'bankIfsc', type: 'text', label: t('masters:party.field.bankIfsc.label'), uppercase: true },
          ],
        },
        {
          title: t('masters:party.form.section.accounting'),
          fields: [
            { name: 'openingBalance', type: 'money', label: t('masters:party.field.openingBalance.label') },
            {
              name: 'openingDrCr',
              type: 'segmented',
              label: t('masters:party.field.openingDrCr.label'),
              options: [
                { value: 'dr', label: enumLabel(t, 'drCr', 'dr') },
                { value: 'cr', label: enumLabel(t, 'drCr', 'cr') },
              ],
            },
            { name: 'creditDays', type: 'number', label: t('masters:party.field.creditDays.label') },
            { name: 'creditLimit', type: 'money', label: t('masters:party.form.creditLimit.label'), hint: t('masters:party.form.creditLimit.hint'), show: (v) => v.partyType !== 'supplier' },
          ],
        },
      ]}
    />
  );
}
