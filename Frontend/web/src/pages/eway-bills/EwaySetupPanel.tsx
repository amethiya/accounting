import { ewayPlaceBody, ewaySettingsBody, ewayTransporterBody } from '@books/shared';
import type { EwayPlace, EwaySetup, EwayTransporter } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { StateSelect } from '../../entities/party/index.js';
import { saveEwayPlace, saveEwaySettings, saveEwayTransporter } from '../../shared/api/eway-bills.js';
import { useModuleMutation } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { stateName, useGstTranslation } from '../../shared/i18n/index.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Button, Drawer, Form, PlainTable, SectionCard, StatusChip, col, toast } from '../../shared/ui/index.js';

/** An address goods leave from. The first one starts from the company's own address. */
export function PlaceForm({ place, company, onDone }: { place: EwayPlace | null; company: EwaySetup['company']; onDone: () => void }) {
  const { t } = useGstTranslation();
  const save = useModuleMutation((body: Parameters<typeof saveEwayPlace>[1]) => saveEwayPlace(place, body));
  return (
    <Form
      columns={1}
      schema={ewayPlaceBody}
      initialValues={
        place
          ? { name: place.name, address: place.address, place: place.place, pincode: place.pincode, stateCode: place.stateCode, registered: place.registered, isDefault: place.isDefault, status: place.status as string }
          : { name: '', ...company, registered: true, isDefault: false, status: 'active' }
      }
      submitLabel={t('gst:eway.save')}
      onCancel={onDone}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('common:record.saved') });
        onDone();
      }}
      fields={[
        { name: 'name', label: t('gst:eway.field.placeName'), type: 'text', required: true, hint: t('gst:eway.hint.placeName'), validation: { maxLength: 100 } },
        { name: 'address', label: t('gst:eway.field.address'), type: 'textarea', required: true, rows: 2, validation: { maxLength: 240 } },
        { name: 'place', label: t('gst:eway.field.city'), type: 'text', required: true, validation: { maxLength: 50 } },
        { name: 'pincode', label: t('gst:eway.field.pincode'), type: 'text', required: true, inputMode: 'numeric', validation: { maxLength: 6 } },
        { name: 'stateCode', label: t('gst:eway.field.state'), type: 'custom', required: true, render: ({ value, onChange }) => <StateSelect value={value as string} onChange={onChange} aria-label={t('gst:eway.field.state')} /> },
        { name: 'registered', label: t('gst:eway.field.registered'), type: 'checkbox', hint: t('gst:eway.hint.registered') },
        { name: 'isDefault', label: t('gst:eway.field.isDefault'), type: 'checkbox' },
        { name: 'status', label: t('gst:eway.field.status'), type: 'select', show: () => place !== null, options: (['active', 'inactive'] as const).map((v) => ({ value: v, label: t(`gst:eway.inUse.${v}`) })) },
      ]}
    />
  );
}

export function TransporterForm({ transporter, onDone }: { transporter: EwayTransporter | null; onDone: () => void }) {
  const { t } = useGstTranslation();
  const save = useModuleMutation((body: Parameters<typeof saveEwayTransporter>[1]) => saveEwayTransporter(transporter, body));
  return (
    <Form
      columns={1}
      schema={ewayTransporterBody}
      initialValues={{ name: transporter?.name ?? '', transporterId: transporter?.transporterId ?? '', phone: transporter?.phone ?? '', status: (transporter?.status ?? 'active') as string }}
      submitLabel={t('gst:eway.save')}
      onCancel={onDone}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('common:record.saved') });
        onDone();
      }}
      fields={[
        { name: 'name', label: t('gst:eway.field.transporterName'), type: 'text', required: true, validation: { maxLength: 100 } },
        { name: 'transporterId', label: t('gst:eway.field.transporterId'), type: 'text', required: true, uppercase: true, hint: t('gst:eway.hint.transporterId'), validation: { maxLength: 15 } },
        { name: 'phone', label: t('gst:eway.field.phone'), type: 'phone' },
        { name: 'status', label: t('gst:eway.field.status'), type: 'select', show: () => transporter !== null, options: (['active', 'inactive'] as const).map((v) => ({ value: v, label: t(`gst:eway.inUse.${v}`) })) },
      ]}
    />
  );
}

/** Dispatch addresses, transporters and the limit: what every e-way bill picks from. */
export function EwaySetupPanel({ setup }: { setup: EwaySetup }) {
  const { t } = useGstTranslation();
  const canAdd = usePermission('ewaybill.create');
  const canEdit = usePermission('ewaybill.edit');
  const saveLimit = useModuleMutation(saveEwaySettings);
  // `undefined` = closed, `null` = a new one.
  const [place, setPlace] = useState<EwayPlace | null | undefined>(undefined);
  const [transporter, setTransporter] = useState<EwayTransporter | null | undefined>(undefined);
  const add = (open: () => void, label: string) =>
    canAdd ? (
      <Button size="sm" onClick={open}>
        <Plus aria-hidden="true" className="h-4 w-4" />
        {label}
      </Button>
    ) : null;

  return (
    <div className="flex flex-col gap-6">
      <SectionCard title={t('gst:eway.places')} description={t('gst:eway.placesHint')} actions={add(() => setPlace(null), t('gst:eway.addPlace'))}>
        <PlainTable<EwayPlace>
          tableId="gst.eway.places"
          rows={setup.places}
          emptyTitle={t('gst:eway.noPlaces')}
          onRowClick={canEdit ? setPlace : undefined}
          columns={[
            col('name', t('gst:eway.field.placeName'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
            col('address', t('gst:eway.field.address'), (r) => `${r.address}, ${r.place} ${r.pincode}`, { mobile: 'subtitle' }),
            col('state', t('gst:eway.field.state'), (r) => stateName(t, r.stateCode)),
            col('status', t('gst:eway.field.status'), (r) => <StatusChip tone={r.status === 'active' ? 'success' : 'neutral'}>{t(r.isDefault ? 'gst:eway.inUse.usual' : `gst:eway.inUse.${r.status}`)}</StatusChip>, { kind: 'status' }),
          ]}
        />
      </SectionCard>
      <SectionCard title={t('gst:eway.transporters')} actions={add(() => setTransporter(null), t('gst:eway.addTransporter'))}>
        <PlainTable<EwayTransporter>
          tableId="gst.eway.transporters"
          rows={setup.transporters}
          emptyTitle={t('gst:eway.noTransporters')}
          onRowClick={canEdit ? setTransporter : undefined}
          columns={[
            col('name', t('gst:eway.field.transporterName'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
            col('id', t('gst:eway.field.transporterId'), (r) => r.transporterId, { mobile: 'subtitle' }),
            col('phone', t('gst:eway.field.phone'), (r) => r.phone ?? ''),
            col('status', t('gst:eway.field.status'), (r) => <StatusChip tone={r.status === 'active' ? 'success' : 'neutral'}>{t(`gst:eway.inUse.${r.status}`)}</StatusChip>, { kind: 'status' }),
          ]}
        />
      </SectionCard>
      <SectionCard title={t('gst:eway.limit')} description={t('gst:eway.limitHint', { limit: formatMoney(setup.limit) })}>
        {canEdit ? (
          <Form
            key={setup.ownStateLimit ?? ''}
            columns={1}
            schema={ewaySettingsBody}
            initialValues={{ ownStateLimit: setup.ownStateLimit ?? '' }}
            submitLabel={t('gst:eway.save')}
            onSubmit={async (body) => {
              await saveLimit.mutateAsync(body);
              toast({ tone: 'success', title: t('common:record.saved') });
            }}
            fields={[{ name: 'ownStateLimit', label: t('gst:eway.field.ownStateLimit'), type: 'money', hint: t('gst:eway.hint.ownStateLimit') }]}
          />
        ) : (
          <p className="text-sm">{setup.ownStateLimit ? formatMoney(setup.ownStateLimit) : formatMoney(setup.limit)}</p>
        )}
      </SectionCard>

      <Drawer open={place !== undefined} onOpenChange={(o) => (o ? undefined : setPlace(undefined))} title={t(place ? 'gst:eway.editPlace' : 'gst:eway.addPlace')}>
        {place !== undefined ? <PlaceForm place={place} company={setup.company} onDone={() => setPlace(undefined)} /> : null}
      </Drawer>
      <Drawer open={transporter !== undefined} onOpenChange={(o) => (o ? undefined : setTransporter(undefined))} title={t(transporter ? 'gst:eway.editTransporter' : 'gst:eway.addTransporter')}>
        {transporter !== undefined ? <TransporterForm transporter={transporter} onDone={() => setTransporter(undefined)} /> : null}
      </Drawer>
    </div>
  );
}
