import { EWAY_BILL_MODES, EWAY_BILL_REASONS, EWAY_VEHICLE_REASONS, ewayBillBody, ewayBillNumberBody, ewayVehicleBody } from '@books/shared';
import type { EwayBill, EwayBillBody, EwayBillDetail, EwayBillNumberBody, EwaySetup, EwayVehicleBody } from '@books/shared';
import { Send } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { PlaceForm } from './EwaySetupPanel.js';
import { StateSelect } from '../../entities/party/index.js';
import { salesDocumentPath } from '../../entities/sales-document/index.js';
import { CancelGovernmentNumber } from '../../features/cancel-government-number/index.js';
import { cancelEwayBill, changeEwayVehicle, downloadEwayFile, getEwayBill, makeEwayBill, saveEwayBill, saveEwayNumber } from '../../shared/api/eway-bills.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useGstTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { saveBlob } from '../../shared/lib/download.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, Button, CardSkeleton, DescriptionList, Drawer, Form, toast } from '../../shared/ui/index.js';

function DetailsForm({ doc, setup, onDone }: { doc: EwayBillDetail; setup: EwaySetup; onDone: () => void }) {
  const { t } = useGstTranslation();
  const bill = doc.bill;
  const save = useModuleMutation((body: EwayBillBody) => saveEwayBill(doc.documentId, body));
  const inUse = <T extends { id: string; status: string }>(rows: T[], current: string | null | undefined) => rows.filter((r) => r.status === 'active' || r.id === current);
  return (
    <Form
      key={`${doc.documentId}:${bill?.version ?? 0}`}
      schema={ewayBillBody}
      initialValues={{
        placeId: bill?.placeId ?? setup.places.find((p) => p.isDefault)?.id ?? '',
        toAddress: bill?.toAddress ?? doc.suggested.toAddress,
        toPlace: bill?.toPlace ?? doc.suggested.toPlace,
        toPincode: bill?.toPincode ?? doc.suggested.toPincode,
        toStateCode: bill?.toStateCode ?? doc.suggested.toStateCode,
        reason: bill?.reason ?? '',
        reasonText: bill?.reasonText ?? '',
        mode: (bill?.mode ?? 'road') as string,
        distanceKm: bill ? String(bill.distanceKm) : '',
        transporterId: bill?.transporterId ?? '',
        transportDocNumber: bill?.transportDocNumber ?? '',
        transportDocDate: bill?.transportDocDate ?? '',
        vehicleNumber: bill?.vehicleNumber ?? '',
        overDimensional: bill?.overDimensional ?? false,
        version: bill?.version ?? null,
      }}
      submitLabel={t('gst:eway.saveDetails')}
      onCancel={onDone}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('gst:eway.detailsSaved') });
      }}
      sections={[
        {
          title: t('gst:eway.section.from'),
          columns: 1,
          fields: [
            {
              name: 'placeId',
              label: t('gst:eway.field.from'),
              type: 'select',
              required: true,
              options: inUse(setup.places, bill?.placeId).map((p) => ({
                value: p.id,
                label: `${p.name} · ${p.place}`,
              })),
            },
            {
              name: 'reason',
              label: t('gst:eway.field.reason'),
              type: 'select',
              required: true,
              show: () => doc.docType === 'delivery_challan',
              options: EWAY_BILL_REASONS.map((r) => ({
                value: r,
                label: t(`gst:eway.reason.${r}`),
              })),
            },
            {
              name: 'reasonText',
              label: t('gst:eway.field.reasonText'),
              type: 'text',
              required: true,
              show: (v) => v.reason === 'others',
              validation: { maxLength: 20 },
            },
          ],
        },
        {
          title: t('gst:eway.section.to'),
          fields: [
            {
              name: 'toAddress',
              label: t('gst:eway.field.address'),
              type: 'textarea',
              required: true,
              rows: 2,
              wide: true,
              validation: { maxLength: 240 },
            },
            {
              name: 'toPlace',
              label: t('gst:eway.field.city'),
              type: 'text',
              required: true,
              validation: { maxLength: 50 },
            },
            {
              name: 'toPincode',
              label: t('gst:eway.field.pincode'),
              type: 'text',
              required: true,
              inputMode: 'numeric',
              validation: { maxLength: 6 },
            },
            {
              name: 'toStateCode',
              label: t('gst:eway.field.state'),
              type: 'custom',
              required: true,
              render: ({ value, onChange }) => <StateSelect value={value as string} onChange={onChange} aria-label={t('gst:eway.field.state')} />,
            },
            {
              name: 'distanceKm',
              label: t('gst:eway.field.distance'),
              type: 'number',
              required: true,
              hint: t('gst:eway.hint.distance'),
            },
          ],
        },
        {
          title: t('gst:eway.section.transport'),
          fields: [
            {
              name: 'mode',
              label: t('gst:eway.field.mode'),
              type: 'segmented',
              required: true,
              wide: true,
              options: EWAY_BILL_MODES.map((m) => ({
                value: m,
                label: t(`gst:eway.mode.${m}`),
              })),
            },
            {
              name: 'transporterId',
              label: t('gst:eway.field.transporter'),
              type: 'select',
              options: [
                { value: '', label: t('gst:eway.ownVehicle') },
                ...inUse(setup.transporters, bill?.transporterId).map((p) => ({
                  value: p.id,
                  label: p.name,
                })),
              ],
            },
            {
              name: 'vehicleNumber',
              label: t('gst:eway.field.vehicle'),
              type: 'text',
              uppercase: true,
              show: (v) => v.mode === 'road',
              hint: t('gst:eway.hint.vehicle'),
              placeholder: 'MH12AB1234',
            },
            {
              name: 'transportDocNumber',
              label: t('gst:eway.field.transportDoc'),
              type: 'text',
              required: (v) => v.mode !== 'road',
              validation: { maxLength: 15 },
              hint: t('gst:eway.hint.transportDoc'),
            },
            {
              name: 'transportDocDate',
              label: t('gst:eway.field.transportDocDate'),
              type: 'date',
              required: (v) => v.mode !== 'road',
            },
            {
              name: 'overDimensional',
              label: t('gst:eway.field.overDimensional'),
              type: 'checkbox',
              show: (v) => v.mode === 'road',
              wide: true,
            },
          ],
        },
      ]}
    />
  );
}

function NumberForm({ doc, bill }: { doc: EwayBillDetail; bill: EwayBill }) {
  const { t } = useGstTranslation();
  const save = useModuleMutation((body: EwayBillNumberBody) => saveEwayNumber(doc.documentId, body));
  return (
    <Form
      key={bill.version}
      schema={ewayBillNumberBody}
      initialValues={{
        number: '',
        date: todayIso(),
        validUntil: '',
        version: bill.version,
      }}
      submitLabel={t('gst:eway.saveNumber')}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('gst:eway.numberSaved') });
      }}
      fields={[
        {
          name: 'number',
          label: t('gst:eway.field.number'),
          type: 'text',
          required: true,
          wide: true,
          inputMode: 'numeric',
          hint: t('gst:eway.hint.number'),
        },
        {
          name: 'date',
          label: t('gst:eway.field.date'),
          type: 'date',
          required: true,
        },
        {
          name: 'validUntil',
          label: t('gst:eway.field.validUntil'),
          type: 'date',
        },
      ]}
    />
  );
}

/** The first vehicle of a bill made with only a transporter, or another one on the way. */
function VehicleForm({ doc, bill, setup, onDone }: { doc: EwayBillDetail; bill: EwayBill; setup: EwaySetup; onDone: () => void }) {
  const { t } = useGstTranslation();
  const save = useModuleMutation((body: EwayVehicleBody) => changeEwayVehicle(doc.documentId, body));
  const from = setup.places.find((p) => p.id === bill.placeId);
  return (
    <Form
      schema={ewayVehicleBody}
      initialValues={{
        vehicleNumber: '',
        fromPlace: from?.place ?? '',
        fromStateCode: from?.stateCode ?? '',
        reason: bill.vehicleNumber ? '' : 'first',
        remark: bill.vehicleNumber ? '' : t('gst:eway.vehicle.firstRemark'),
        version: bill.version,
      }}
      submitLabel={t('gst:eway.vehicle.save')}
      onCancel={onDone}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('gst:eway.vehicle.saved') });
        onDone();
      }}
      fields={[
        {
          name: 'vehicleNumber',
          label: t('gst:eway.field.vehicle'),
          type: 'text',
          required: true,
          uppercase: true,
          wide: true,
          placeholder: 'MH12AB1234',
        },
        {
          name: 'fromPlace',
          label: t('gst:eway.vehicle.from'),
          type: 'text',
          required: true,
          validation: { maxLength: 50 },
        },
        {
          name: 'fromStateCode',
          label: t('gst:eway.field.state'),
          type: 'custom',
          required: true,
          render: ({ value, onChange }) => <StateSelect value={value as string} onChange={onChange} aria-label={t('gst:eway.field.state')} />,
        },
        {
          name: 'reason',
          label: t('gst:eway.vehicle.why'),
          type: 'select',
          required: true,
          show: () => !!bill.vehicleNumber,
          options: EWAY_VEHICLE_REASONS.filter((r) => r !== 'first').map((r) => ({
            value: r as string,
            label: t(`gst:eway.vehicle.reason.${r}`),
          })),
        },
        {
          name: 'remark',
          label: t('gst:eway.field.reasonText'),
          type: 'text',
          required: true,
          show: () => !!bill.vehicleNumber,
          validation: { maxLength: 50 },
        },
      ]}
    />
  );
}

/** One invoice or challan: its transport details, then the file, then the number from the portal. */
export function EwayBillDrawer({ documentId, setup, onClose }: { documentId: string | null; setup: EwaySetup; onClose: () => void }) {
  const { t } = useGstTranslation();
  const query = useModuleQuery(['eway-bills', 'document', documentId], (signal) => getEwayBill(documentId!, signal), documentId !== null);
  const canEdit = usePermission('ewaybill.edit');
  const canAddPlace = usePermission('ewaybill.create');
  const canCancel = usePermission('ewaybill.delete');
  const canExport = usePermission('ewaybill.export');
  const [cancelling, setCancelling] = useState(false);
  const [moving, setMoving] = useState(false);
  const onError = (e: unknown) => toast({ tone: 'danger', title: translateApiError(e) });
  const make = useModuleMutation(() => makeEwayBill(documentId!));
  const download = useModuleMutation(() => downloadEwayFile([documentId!]));
  const cancel = useModuleMutation((v: Parameters<typeof cancelEwayBill>[1]) => cancelEwayBill(documentId!, v));
  const doc = query.data?.documentId === documentId ? query.data : undefined;
  const bill = doc?.bill ?? null;
  const { connection } = setup;
  /** The app tells the government itself; otherwise the user does that on their site. */
  const direct = bill?.source === 'direct' && connection.on && connection.practice === bill.practice;

  let body;
  if (query.isError) body = <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('gst:eway.title')} />;
  else if (!doc) body = <CardSkeleton className="h-64" />;
  else if (bill?.number)
    body = (
      <>
        {bill.practice ? <Alert tone="warning" title={t('gst:connect.practiceNumber')} /> : null}
        <DescriptionList
          items={[
            { label: t('gst:eway.field.number'), value: bill.number },
            { label: t('gst:eway.field.date'), value: formatDate(bill.date!) },
            {
              label: t('gst:eway.field.validUntil'),
              value: bill.validUntil ? formatDate(bill.validUntil) : '—',
            },
            { label: t('gst:eway.field.from'), value: bill.placeName },
            {
              label: t('gst:eway.section.to'),
              value: `${bill.toAddress}, ${bill.toPlace} ${bill.toPincode}`,
            },
            {
              label: t('gst:eway.field.mode'),
              value: t(`gst:eway.mode.${bill.mode}`),
            },
            {
              label: t('gst:eway.field.transporter'),
              value: bill.transporterName ?? t('gst:eway.ownVehicle'),
            },
            {
              label: t('gst:eway.field.vehicle'),
              value: bill.vehicleNumber ?? '—',
            },
          ]}
        />
        {!bill.vehicleNumber && bill.mode === 'road' ? <Alert tone="info" title={t('gst:eway.vehicle.missing')} /> : null}
        {moving ? (
          <section className="flex flex-col gap-3 rounded-md border border-border p-4">
            <h3 className="font-semibold">{t(bill.vehicleNumber ? 'gst:eway.vehicle.change' : 'gst:eway.vehicle.add')}</h3>
            {direct ? null : <p className="text-sm text-text-muted">{t('gst:eway.vehicle.byHand')}</p>}
            <VehicleForm doc={doc} bill={bill} setup={setup} onDone={() => setMoving(false)} />
          </section>
        ) : null}
      </>
    );
  else if (!canEdit) body = <Alert tone="info" title={t(bill ? 'gst:eway.status.ready' : 'gst:eway.noDetails')} />;
  else if (setup.places.length === 0)
    body = (
      <>
        <Alert tone="info" title={t('gst:eway.firstPlace')} />
        {canAddPlace ? <PlaceForm place={null} company={setup.company} onDone={() => undefined} /> : null}
      </>
    );
  else
    body = (
      <>
        {bill && doc.problems.length === 0 ? (
          <section className="flex flex-col gap-3 rounded-md border border-border p-4">
            <h3 className="font-semibold">{t('gst:eway.next')}</h3>
            {connection.on ? (
              <>
                <p className="text-sm text-text-muted">{t(connection.practice ? 'gst:connect.practiceNote' : 'gst:connect.nextBody')}</p>
                {doc.einvoiceFirst ? (
                  <Alert
                    tone="warning"
                    title={t('gst:eway.einvoiceFirst')}
                    description={
                      <Link className="underline" to={`/gst/einvoices?document=${doc.documentId}`}>
                        {t('gst:eway.openEinvoice')}
                      </Link>
                    }
                  />
                ) : (
                  <div>
                    <Button
                      loading={make.isPending}
                      onClick={() =>
                        make.mutate(undefined, {
                          onSuccess: () =>
                            toast({
                              tone: 'success',
                              title: t('gst:eway.numberSaved'),
                            }),
                          onError,
                        })
                      }
                    >
                      <Send aria-hidden="true" className="h-4 w-4" />
                      {t('gst:connect.getNumber')}
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <>
                <p className="text-sm text-text-muted">{t('gst:eway.nextBody')}</p>
                {doc.einvoiceFirst ? <Alert tone="info" title={t('gst:eway.einvoiceFirst')} /> : null}
                {canExport ? (
                  <div>
                    <Button
                      variant="secondary"
                      loading={download.isPending}
                      onClick={() =>
                        download.mutate(undefined, {
                          onSuccess: (f) => saveBlob(f.blob, f.contentDisposition, 'eway-bill.json'),
                          onError,
                        })
                      }
                    >
                      {t('gst:eway.download')}
                    </Button>
                  </div>
                ) : null}
                <NumberForm doc={doc} bill={bill} />
              </>
            )}
          </section>
        ) : null}
        <DetailsForm doc={doc} setup={setup} onDone={onClose} />
      </>
    );

  return (
    <Drawer
      open={documentId !== null}
      onOpenChange={(o) => (o ? undefined : onClose())}
      title={doc ? `${t('gst:eway.title')} · ${doc.number ?? ''}` : t('gst:eway.title')}
      description={doc ? `${doc.customerName} · ${formatDate(doc.date)} · ${formatMoney(doc.value)}` : undefined}
    >
      <div className="flex flex-col gap-5">
        {doc?.problems.map((p) => (
          <Alert
            key={p}
            tone="warning"
            title={t(`gst:eway.problem.${p}`)}
            description={
              <Link className="underline" to={salesDocumentPath(doc.docType, doc.documentId)}>
                {t('gst:eway.openDocument')}
              </Link>
            }
          />
        ))}
        {body}
        {bill && (canCancel || (canEdit && bill.number)) ? (
          <div className="flex flex-wrap gap-2">
            {canEdit && bill.number && bill.mode === 'road' && !moving ? (
              <Button variant="secondary" onClick={() => setMoving(true)}>
                {t(bill.vehicleNumber ? 'gst:eway.vehicle.change' : 'gst:eway.vehicle.add')}
              </Button>
            ) : null}
            {canCancel ? (
              <Button variant="outline" onClick={() => setCancelling(true)}>
                {t(bill.practice ? 'gst:connect.removePractice' : bill.number ? 'gst:eway.cancel' : 'gst:eway.removeDetails')}
              </Button>
            ) : null}
          </div>
        ) : null}
        {doc?.history.length ? (
          <section className="flex flex-col gap-1 text-sm">
            <h3 className="font-semibold">{t('gst:eway.history')}</h3>
            {doc.history.map((h) => (
              <p key={h.id} className="text-text-muted">{`${h.number ?? t('gst:eway.withoutNumber')} · ${h.cancelReason ?? ''}`}</p>
            ))}
          </section>
        ) : null}
      </div>
      <CancelGovernmentNumber
        open={cancelling}
        onOpenChange={setCancelling}
        title={t(bill?.practice ? 'gst:connect.removeTitle' : bill?.number ? 'gst:eway.cancelTitle' : 'gst:eway.removeTitle')}
        description={t(bill?.practice ? 'gst:connect.removeBody' : !bill?.number ? 'gst:eway.removeBody' : direct ? 'gst:eway.cancelDirect' : 'gst:eway.cancelBody')}
        confirmLabel={t(bill?.practice ? 'gst:connect.removePractice' : bill?.number ? 'gst:eway.cancel' : 'gst:eway.removeDetails')}
        askReason={!!bill?.number && !bill.practice}
        onCancel={(why) => cancel.mutateAsync({ ...why, version: bill!.version })}
      />
    </Drawer>
  );
}
