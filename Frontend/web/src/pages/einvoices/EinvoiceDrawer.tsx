import { EINVOICE_SUPPLIES, einvoiceDetailsBody, einvoiceNumberBody } from '@books/shared';
import type { EinvoiceDetail, EinvoiceDetailsBody, EinvoiceNumberBody, EinvoiceSetup } from '@books/shared';
import { Send } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { creditNotePath, salesDocumentPath } from '../../entities/sales-document/index.js';
import { CancelGovernmentNumber } from '../../features/cancel-government-number/index.js';
import { cancelEinvoice, downloadEinvoiceFile, getEinvoice, makeEinvoice, saveEinvoiceDetails, saveEinvoiceNumber } from '../../shared/api/einvoices.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useGstTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime, todayIso } from '../../shared/lib/dates.js';
import { saveBlob } from '../../shared/lib/download.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, Button, CardSkeleton, DescriptionList, Drawer, Form, StatusChip, toast } from '../../shared/ui/index.js';

function DetailsForm({ doc, onDone }: { doc: EinvoiceDetail; onDone: () => void }) {
  const { t } = useGstTranslation();
  const save = useModuleMutation((body: EinvoiceDetailsBody) => saveEinvoiceDetails(doc.documentId, body));
  const d = doc.details;
  return (
    <Form
      key={`${doc.documentId}:${doc.version ?? 0}`}
      schema={einvoiceDetailsBody}
      initialValues={{
        supply: d.supply as string,
        buyerAddress: d.buyerAddress,
        buyerPlace: d.buyerPlace,
        buyerPincode: d.buyerPincode ?? '',
        shipPlace: d.shipPlace ?? '',
        shipPincode: d.shipPincode ?? '',
        countryCode: d.countryCode ?? '',
        portCode: d.portCode ?? '',
        shippingBillNumber: d.shippingBillNumber ?? '',
        shippingBillDate: d.shippingBillDate ?? '',
        version: doc.version,
      }}
      submitLabel={t('gst:eway.saveDetails')}
      onCancel={onDone}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('gst:eway.detailsSaved') });
      }}
      sections={[
        {
          title: t('gst:einvoice.section.buyer'),
          fields: [
            { name: 'supply', label: t('gst:einvoice.field.supply'), type: 'select', required: true, wide: true, show: () => !doc.isExport, options: EINVOICE_SUPPLIES.map((s) => ({ value: s, label: t(`gst:einvoice.supply.${s}`) })) },
            { name: 'buyerAddress', label: t('gst:eway.field.address'), type: 'textarea', required: true, rows: 2, wide: true, validation: { maxLength: 200 } },
            { name: 'buyerPlace', label: t('gst:eway.field.city'), type: 'text', required: true, validation: { maxLength: 50 } },
            { name: 'buyerPincode', label: t('gst:eway.field.pincode'), type: 'text', required: true, inputMode: 'numeric', show: () => !doc.isExport, validation: { maxLength: 6 } },
          ],
        },
        ...(doc.shipsElsewhere
          ? [
              {
                title: t('gst:einvoice.section.ship'),
                fields: [
                  { name: 'shipPlace' as const, label: t('gst:eway.field.city'), type: 'text' as const, required: true, validation: { maxLength: 50 } },
                  { name: 'shipPincode' as const, label: t('gst:eway.field.pincode'), type: 'text' as const, inputMode: 'numeric' as const, validation: { maxLength: 6 } },
                ],
              },
            ]
          : []),
        ...(doc.isExport
          ? [
              {
                title: t('gst:einvoice.section.export'),
                fields: [
                  { name: 'countryCode' as const, label: t('gst:einvoice.field.country'), type: 'text' as const, required: true, uppercase: true, hint: t('gst:einvoice.hint.country'), validation: { maxLength: 2 } },
                  { name: 'portCode' as const, label: t('gst:einvoice.field.port'), type: 'text' as const, uppercase: true, hint: t('gst:einvoice.hint.port'), validation: { maxLength: 10 } },
                  { name: 'shippingBillNumber' as const, label: t('gst:einvoice.field.shippingBill'), type: 'text' as const, validation: { maxLength: 20 } },
                  { name: 'shippingBillDate' as const, label: t('gst:einvoice.field.shippingBillDate'), type: 'date' as const },
                ],
              },
            ]
          : []),
      ]}
    />
  );
}

/** Typed by hand from the government site. When the number is there already, only its QR code is still missing. */
function NumberForm({ doc }: { doc: EinvoiceDetail }) {
  const { t } = useGstTranslation();
  const save = useModuleMutation((body: EinvoiceNumberBody) => saveEinvoiceNumber(doc.documentId, body));
  return (
    <Form
      key={doc.version}
      columns={1}
      schema={einvoiceNumberBody}
      initialValues={{ irn: doc.irn ?? '', ackNumber: doc.ackNumber ?? '', ackDate: doc.ackAt ? doc.ackAt.slice(0, 10) : todayIso(), signedQr: '', version: doc.version }}
      submitLabel={t(doc.irn ? 'gst:einvoice.saveQr' : 'gst:eway.saveNumber')}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('gst:einvoice.numberSaved') });
      }}
      fields={[
        { name: 'irn', label: t('gst:einvoice.field.irn'), type: 'text', required: true, show: () => !doc.irn, hint: t('gst:einvoice.hint.irn'), validation: { maxLength: 64 } },
        { name: 'ackNumber', label: t('gst:einvoice.field.ackNumber'), type: 'text', required: true, show: () => !doc.irn, inputMode: 'numeric', validation: { maxLength: 20 } },
        { name: 'ackDate', label: t('gst:einvoice.field.ackDate'), type: 'date', required: true, show: () => !doc.irn },
        { name: 'signedQr', label: t('gst:einvoice.field.qr'), type: 'textarea', rows: 3, required: !!doc.irn, hint: t('gst:einvoice.hint.qr') },
      ]}
    />
  );
}

/** One invoice or credit note: what is missing, its number, and its cancellation. */
export function EinvoiceDrawer({ documentId, setup, onClose }: { documentId: string | null; setup: EinvoiceSetup; onClose: () => void }) {
  const { t } = useGstTranslation();
  const query = useModuleQuery(['einvoices', 'document', documentId], (signal) => getEinvoice(documentId!, signal), documentId !== null);
  const canEdit = usePermission('einvoice.edit');
  const canCancel = usePermission('einvoice.delete');
  const canExport = usePermission('einvoice.export');
  const canEway = usePermission('ewaybill.view');
  const [cancelling, setCancelling] = useState(false);
  const onError = (e: unknown) => toast({ tone: 'danger', title: translateApiError(e) });
  const download = useModuleMutation(() => downloadEinvoiceFile([documentId!]));
  const make = useModuleMutation(() => makeEinvoice(documentId!));
  const cancel = useModuleMutation((v: Parameters<typeof cancelEinvoice>[1]) => cancelEinvoice(documentId!, v));
  const doc = query.data?.documentId === documentId ? query.data : undefined;
  const { connection } = setup;
  /** The app cancels it with the government itself; otherwise the user does that on their site first. */
  const direct = doc?.source === 'direct' && connection.on && connection.practice === doc.practice;
  const late = !!doc?.cancelBefore && Date.parse(doc.cancelBefore) < Date.now();

  let body;
  if (query.isError) body = <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('gst:einvoice.title')} />;
  else if (!doc) body = <CardSkeleton className="h-64" />;
  else if (doc.irn)
    body = (
      <>
        {doc.practice ? <Alert tone="warning" title={t('gst:connect.practiceNumber')} /> : null}
        {doc.status === 'cancelled' ? <Alert tone="info" title={t('gst:einvoice.cancelledNote')} /> : null}
        <DescriptionList
          items={[
            { label: t('gst:einvoice.field.irn'), value: <span className="break-all">{doc.irn}</span> },
            { label: t('gst:einvoice.field.ackNumber'), value: doc.ackNumber ?? '' },
            { label: t('gst:einvoice.field.ackDate'), value: doc.ackAt ? (doc.source === 'typed' ? formatDate(doc.ackAt) : formatDateTime(doc.ackAt)) : '' },
            { label: t('gst:einvoice.field.qrOnInvoice'), value: <StatusChip tone={doc.hasQr ? 'success' : 'warning'}>{t(doc.hasQr ? 'gst:einvoice.qr.yes' : 'gst:einvoice.qr.no')}</StatusChip> },
            ...(doc.cancelledAt
              ? [
                  { label: t('gst:einvoice.field.cancelledAt'), value: formatDate(doc.cancelledAt) },
                  { label: t('common:record.reason'), value: doc.cancelReason ?? '' },
                ]
              : doc.cancelBefore && !doc.practice
                ? [{ label: t('gst:einvoice.field.cancelBefore'), value: formatDateTime(doc.cancelBefore) }]
                : []),
          ]}
        />
        {!doc.hasQr && doc.status === 'done' && canEdit ? (
          <section className="flex flex-col gap-3 rounded-md border border-border p-4">
            <h3 className="font-semibold">{t('gst:einvoice.addQr')}</h3>
            <NumberForm doc={doc} />
          </section>
        ) : null}
      </>
    );
  else if (doc.status === 'not_needed' && !setup.on) body = <Alert tone="info" title={t('gst:einvoice.offTitle')} description={t('gst:einvoice.offDocument')} />;
  else if (!canEdit) body = <Alert tone="info" title={t(`gst:einvoice.status.${doc.status}`)} />;
  else
    body = (
      <>
        {doc.status === 'not_needed' ? <Alert tone="info" title={t('gst:einvoice.notNeededNote')} /> : null}
        {doc.status === 'needed' && doc.problems.length === 0 ? (
          <section className="flex flex-col gap-3 rounded-md border border-border p-4">
            <h3 className="font-semibold">{t('gst:einvoice.next')}</h3>
            {connection.on ? (
              <>
                <p className="text-sm text-text-muted">{t(connection.practice ? 'gst:connect.practiceNote' : 'gst:connect.nextBody')}</p>
                <div>
                  <Button loading={make.isPending} onClick={() => make.mutate(undefined, { onSuccess: () => toast({ tone: 'success', title: t('gst:einvoice.numberSaved') }), onError })}>
                    <Send aria-hidden="true" className="h-4 w-4" />
                    {t('gst:connect.getNumber')}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-text-muted">{t('gst:einvoice.nextBody')}</p>
                {canExport ? (
                  <div>
                    <Button variant="secondary" loading={download.isPending} onClick={() => download.mutate(undefined, { onSuccess: (f) => saveBlob(f.blob, f.contentDisposition, 'e-invoice.json'), onError })}>
                      {t('gst:eway.download')}
                    </Button>
                  </div>
                ) : null}
                <NumberForm doc={doc} />
              </>
            )}
          </section>
        ) : null}
        <DetailsForm doc={doc} onDone={onClose} />
      </>
    );

  return (
    <Drawer
      open={documentId !== null}
      onOpenChange={(o) => (o ? undefined : onClose())}
      title={doc ? `${t('gst:einvoice.one')} · ${doc.number ?? ''}` : t('gst:einvoice.one')}
      description={doc ? `${doc.customerName} · ${formatDate(doc.date)} · ${formatMoney(doc.value)}` : undefined}
    >
      <div className="flex flex-col gap-5">
        {doc?.problems.map((p) => (
          <Alert
            key={p}
            tone="warning"
            title={t(`gst:einvoice.problem.${p}`)}
            description={
              p === 'hsn' || p === 'number' || p === 'sez_tax' ? (
                <Link className="underline" to={doc.docType === 'credit_note' ? creditNotePath(doc.documentId) : salesDocumentPath(doc.docType, doc.documentId)}>
                  {t('gst:eway.openDocument')}
                </Link>
              ) : p === 'company_address' ? (
                <Link className="underline" to="/settings/company">
                  {t('gst:einvoice.setup.openCompany')}
                </Link>
              ) : undefined
            }
          />
        ))}
        {body}
        {doc?.status === 'done' ? (
          <div className="flex flex-wrap gap-2">
            {canEway && doc.docType === 'sales_invoice' ? (
              <Button asChild variant="secondary">
                <Link to={`/gst/eway-bills?document=${doc.documentId}`}>{t('gst:einvoice.openEway')}</Link>
              </Button>
            ) : null}
            {canCancel ? (
              <Button variant="outline" disabled={late && direct && !doc.practice} onClick={() => setCancelling(true)}>
                {t(doc.practice ? 'gst:connect.removePractice' : 'gst:einvoice.cancel')}
              </Button>
            ) : null}
            {late && !doc.practice ? <p className="w-full text-sm text-text-muted">{t('gst:einvoice.lateNote', { count: setup.rules.cancelHours })}</p> : null}
          </div>
        ) : null}
      </div>
      <CancelGovernmentNumber
        open={cancelling}
        onOpenChange={setCancelling}
        title={t(doc?.practice ? 'gst:connect.removeTitle' : 'gst:einvoice.cancelTitle')}
        description={t(doc?.practice ? 'gst:connect.removeBody' : direct ? 'gst:einvoice.cancelDirect' : 'gst:einvoice.cancelByHand', { count: setup.rules.cancelHours })}
        confirmLabel={t(doc?.practice ? 'gst:connect.removePractice' : 'gst:einvoice.cancel')}
        askReason={!doc?.practice}
        onCancel={(why) => cancel.mutateAsync({ ...why, version: doc!.version! })}
      />
    </Drawer>
  );
}
