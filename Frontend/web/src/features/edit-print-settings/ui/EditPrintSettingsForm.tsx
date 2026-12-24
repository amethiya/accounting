import { UPI_ID_MAX, UPI_ID_PATTERN, paperSize } from '@books/shared';
import type { SettingsView } from '@books/shared';
import { useState } from 'react';

import { InvoiceDesigner } from './InvoiceDesigner.js';
import { PrintPreview } from './PrintPreview.js';
import { SettingsForm, useSectionSave } from '../../../entities/company-settings/index.js';
import { listMasters } from '../../../shared/api/masters.js';
import { putPrint } from '../../../shared/api/settings.js';
import { enumLabel, useSettingsTranslation } from '../../../shared/i18n/index.js';

const TERMS_MAX = 2000;
const FOOTER_MAX = 500;
const LABEL_MAX = 60;

function toValues({ print: p }: SettingsView) {
  return {
    paperSize: p.paperSize,
    showLogo: p.showLogo,
    showBankDetails: p.showBankDetails,
    /** Blank: no particular account, so the first active one is printed. */
    bankAccountId: p.bankAccount?.id ?? '',
    showSignature: p.showSignature,
    signatoryLabel: p.signatoryLabel ?? '',
    terms: p.terms ?? '',
    footer: p.footer ?? '',
    upiId: p.upiId ?? '',
    watermarkPendingReview: p.watermarkPendingReview,
    design: p.design,
  };
}
type Values = ReturnType<typeof toValues>;

const orNull = (text: string) => (text.trim() === '' ? null : text);

const toBody = (values: Values) => ({
  ...values,
  bankAccountId: orNull(values.bankAccountId),
  signatoryLabel: orNull(values.signatoryLabel),
  terms: orNull(values.terms),
  footer: orNull(values.footer),
  upiId: orNull(values.upiId.trim()),
});

/** The server draws only what it would also save. */
const canPreview = ({ terms, footer, signatoryLabel, upiId }: Values) =>
  terms.length <= TERMS_MAX && footer.length <= FOOTER_MAX && signatoryLabel.length <= LABEL_MAX && (upiId.trim() === '' || UPI_ID_PATTERN.test(upiId.trim()));

export interface EditPrintSettingsFormProps {
  settings: SettingsView;
  canEdit: boolean;
}

/** T-0903 D6: how documents print, designed beside a live preview of an invoice. */
export function EditPrintSettingsForm({ settings, canEdit }: EditPrintSettingsFormProps) {
  const { t } = useSettingsTranslation();
  const section = useSectionSave(putPrint);
  const [shown, setShown] = useState(() => toValues(settings));

  async function loadBankAccounts() {
    const active = (await listMasters('bank-accounts', { status: 'active', pageSize: 100 })).data.map((a) => ({ value: a.id, label: a.name }));
    const saved = settings.print.bankAccount;
    return [
      { value: '', label: t('settings:print.bankAccount.first') },
      ...active,
      // The saved account stays visible even when it is no longer active; the server says if it can't be used.
      ...(saved && !active.some((a) => a.value === saved.id) ? [{ value: saved.id, label: saved.name }] : []),
    ];
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,25rem)] xl:items-start">
    <SettingsForm
      key={settings.version}
      canEdit={canEdit}
      initialValues={toValues(settings)}
      toBody={(values) => ({ ...toBody(values), expectedVersion: settings.version })}
      onValuesChange={setShown}
      onSubmit={section.save}
      notice={section.notice}
      sections={[
        {
          title: t('settings:print.section.design'),
          description: t('settings:print.design.body'),
          fields: [],
          content: ({ values, set }) => <InvoiceDesigner value={values.design} onChange={(design) => set({ design })} disabled={!canEdit} />,
        },
        {
          title: t('settings:print.section.layout'),
          fields: [
            {
              name: 'paperSize',
              type: 'select',
              label: t('settings:print.paperSize.label'),
              options: paperSize.options.map((value) => ({ value, label: enumLabel(t, 'paperSize', value) })),
            },
            { name: 'showLogo', type: 'checkbox', label: t('settings:print.showLogo.label'), wide: true },
            { name: 'showBankDetails', type: 'checkbox', label: t('settings:print.showBankDetails.label'), wide: true },
            {
              name: 'bankAccountId',
              type: 'select',
              label: t('settings:print.bankAccount.label'),
              show: (values) => values.showBankDetails,
              loadOptions: loadBankAccounts,
            },
            { name: 'showSignature', type: 'checkbox', label: t('settings:print.showSignature.label'), wide: true },
            {
              name: 'signatoryLabel',
              type: 'text',
              label: t('settings:print.signatoryLabel.label'),
              placeholder: t('settings:print.signatoryLabel.default'),
              show: (values) => values.showSignature,
              validation: { maxLength: LABEL_MAX },
            },
          ],
        },
        {
          title: t('settings:print.section.payment'),
          fields: [
            {
              name: 'upiId',
              type: 'text',
              label: t('settings:print.upiId.label'),
              hint: t('settings:print.upiId.hint'),
              placeholder: t('settings:print.upiId.placeholder'),
              autoComplete: 'off',
              validation: { maxLength: UPI_ID_MAX, pattern: UPI_ID_PATTERN, message: t('settings:print.upiId.invalid') },
            },
          ],
        },
        {
          title: t('settings:print.section.text'),
          fields: [
            {
              name: 'terms',
              type: 'textarea',
              label: t('settings:print.terms.label'),
              hint: (values) => t('settings:print.counter', { used: values.terms.length, max: TERMS_MAX }),
              rows: 5,
              validation: { maxLength: TERMS_MAX },
            },
            {
              name: 'footer',
              type: 'textarea',
              label: t('settings:print.footer.label'),
              hint: (values) => t('settings:print.counter', { used: values.footer.length, max: FOOTER_MAX }),
              rows: 3,
              validation: { maxLength: FOOTER_MAX },
            },
          ],
        },
        {
          title: t('settings:print.section.review'),
          columns: 1,
          fields: [{ name: 'watermarkPendingReview', type: 'checkbox', label: t('settings:print.watermark.label'), hint: t('settings:print.watermark.hint') }],
        },
      ]}
    />
    <PrintPreview body={canPreview(shown) ? toBody(shown) : null} />
    </div>
  );
}
