import { UPI_ID_MAX, UPI_ID_PATTERN, paperSize } from '@books/shared';
import type { PaperSize, PrintDesign, SettingsView } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';

import { InvoiceDesigner } from './InvoiceDesigner.js';
import { PrintPreview } from './PrintPreview.js';
import {
  SectionFooter,
  SettingsFormCard,
  SettingsConflictNotice,
  bannerError,
  serverFieldText,
  useSectionSave,
} from '../../../entities/company-settings/index.js';
import { listMasters, mastersKeys } from '../../../shared/api/masters.js';
import { putPrint } from '../../../shared/api/settings.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { enumLabel, translateApiError, useSettingsTranslation } from '../../../shared/i18n/index.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Alert, Checkbox, FormField, Input, Select, Textarea, FormSection } from '../../../shared/ui/index.js';

const TERMS_MAX = 2000;
const FOOTER_MAX = 500;
const LABEL_MAX = 60;
/** The select's value for "no particular account": the server picks the first active one at render time. */
const FIRST_ACCOUNT = 'first';

interface Values {
  paperSize: PaperSize;
  showLogo: boolean;
  showBankDetails: boolean;
  bankAccountId: string;
  showSignature: boolean;
  signatoryLabel: string;
  terms: string;
  footer: string;
  upiId: string;
  watermarkPendingReview: boolean;
  design: PrintDesign;
}

function toValues(settings: SettingsView): Values {
  const p = settings.print;
  return {
    paperSize: p.paperSize,
    showLogo: p.showLogo,
    showBankDetails: p.showBankDetails,
    bankAccountId: p.bankAccount?.id ?? FIRST_ACCOUNT,
    showSignature: p.showSignature,
    signatoryLabel: p.signatoryLabel ?? '',
    terms: p.terms ?? '',
    footer: p.footer ?? '',
    upiId: p.upiId ?? '',
    watermarkPendingReview: p.watermarkPendingReview,
    design: p.design,
  };
}

const FIELDS = ['paperSize', 'bankAccountId', 'signatoryLabel', 'terms', 'footer', 'upiId'] as const;
const BANK_REASONS = ['SETTINGS_BANK_ACCOUNT_INVALID'] as const;

/** Characters left, announced politely; turns to the error colour past the limit. */
function Counter({ used, max }: { used: number; max: number }) {
  const { t } = useSettingsTranslation();
  return (
    <p className={used > max ? 'text-sm text-danger' : 'text-sm text-text-subtle'} aria-live="polite">
      {t('settings:print.counter', { used, max })}
    </p>
  );
}

export interface EditPrintSettingsFormProps {
  settings: SettingsView;
  canEdit: boolean;
}

/** T-0903 D6: how documents print, designed beside a live preview of an invoice. */
export function EditPrintSettingsForm({ settings, canEdit }: EditPrintSettingsFormProps) {
  const { t } = useSettingsTranslation();
  const companyKey = useCompanyKey();
  const [values, setValues] = useState<Values>(() => toValues(settings));
  const saver = useSectionSave(putPrint, t('settings:toast.saved'));

  useEffect(() => {
    setValues(toValues(settings));
  }, [settings]);

  const accounts = useQuery({
    queryKey: mastersKeys.list(companyKey, 'bank-accounts', { status: 'active', pageSize: 100 }),
    queryFn: () => listMasters('bank-accounts', { status: 'active', pageSize: 100 }),
    staleTime: 30_000,
  });
  const accountOptions = useMemo(() => {
    const options = [{ value: FIRST_ACCOUNT, label: t('settings:print.bankAccount.first') }];
    const seen = new Set<string>();
    for (const account of accounts.data?.data ?? []) {
      seen.add(account.id);
      options.push({ value: account.id, label: account.name });
    }
    // The saved account stays visible even when it is no longer in the active list; the server says if it is invalid.
    if (settings.print.bankAccount && !seen.has(settings.print.bankAccount.id)) {
      options.push({ value: settings.print.bankAccount.id, label: settings.print.bankAccount.name });
    }
    return options;
  }, [accounts.data, settings.print.bankAccount, t]);

  const set = <K extends keyof Values>(key: K, value: Values[K]) => {
    saver.clearError();
    setValues((current) => ({ ...current, [key]: value }));
  };

  const tooLong = values.terms.length > TERMS_MAX || values.footer.length > FOOTER_MAX || values.signatoryLabel.length > LABEL_MAX;
  const upiId = values.upiId.trim();
  const upiInvalid = upiId !== '' && !UPI_ID_PATTERN.test(upiId);
  const banner = bannerError(saver.error, BANK_REASONS, FIELDS);
  const paperOptions = paperSize.options.map((value) => ({ value, label: enumLabel(t, 'paperSize', value) }));

  const invalid = tooLong || upiInvalid;
  const body = {
      paperSize: values.paperSize,
      showLogo: values.showLogo,
      showBankDetails: values.showBankDetails,
      bankAccountId: values.bankAccountId === FIRST_ACCOUNT ? null : values.bankAccountId,
      showSignature: values.showSignature,
      signatoryLabel: values.signatoryLabel.trim() === '' ? null : values.signatoryLabel,
      terms: values.terms.trim() === '' ? null : values.terms,
      footer: values.footer.trim() === '' ? null : values.footer,
      upiId: upiId === '' ? null : upiId,
      watermarkPendingReview: values.watermarkPendingReview,
      design: values.design,
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!invalid) await saver.save({ expectedVersion: settings.version, ...body });
  }

  const dirty = JSON.stringify(values) !== JSON.stringify(toValues(settings));
  const over = (len: number, max: number) => (len > max ? t('validation:code.TOO_LONG', { max }) : undefined);

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,25rem)] xl:items-start">
    <SettingsFormCard
      onSubmit={(e) => void submit(e)}
      notices={
        <>
          {saver.conflict ? <SettingsConflictNotice onReload={() => void saver.reload()} reloading={saver.reloading} /> : null}
          {banner ? <Alert tone="danger" title={translateApiError(banner)} /> : null}
        </>
      }
      footer={<SectionFooter busy={saver.busy} readOnly={!canEdit} disabled={invalid} dirty={dirty} />}
    >

      <FormSection title={t('settings:print.section.design')} description={t('settings:print.design.body')}>
        <fieldset disabled={!canEdit}>
          <InvoiceDesigner value={values.design} onChange={(design) => set('design', design)} disabled={!canEdit} />
        </fieldset>
      </FormSection>

      <FormSection title={t('settings:print.section.layout')}>
        <fieldset className="flex flex-col gap-4" disabled={!canEdit}>
        <FormField id="settings-paperSize" label={t('settings:print.paperSize.label')} className="max-w-xs" {...withDefined('error', serverFieldText(saver.error, ['paperSize']))}>
          <Select
            options={paperOptions}
            value={values.paperSize}
            disabled={!canEdit}
            onValueChange={(v) => set('paperSize', v as PaperSize)}
            aria-label={t('settings:print.paperSize.label')}
          />
        </FormField>
        <Checkbox label={t('settings:print.showLogo.label')} checked={values.showLogo} onChange={(e) => set('showLogo', e.target.checked)} />
        <Checkbox
          label={t('settings:print.showBankDetails.label')}
          checked={values.showBankDetails}
          onChange={(e) => set('showBankDetails', e.target.checked)}
        />
        {values.showBankDetails ? (
          <FormField
            id="settings-bankAccount"
            label={t('settings:print.bankAccount.label')}
            className="max-w-md"
            {...withDefined('error', serverFieldText(saver.error, ['bankAccountId'], BANK_REASONS))}
          >
            <Select
              options={accountOptions}
              value={values.bankAccountId}
              disabled={!canEdit}
              onValueChange={(v) => set('bankAccountId', v)}
              aria-label={t('settings:print.bankAccount.label')}
            />
          </FormField>
        ) : null}
        <Checkbox
          label={t('settings:print.showSignature.label')}
          checked={values.showSignature}
          onChange={(e) => set('showSignature', e.target.checked)}
        />
        {values.showSignature ? (
          <FormField
            id="settings-signatoryLabel"
            label={t('settings:print.signatoryLabel.label')}
            className="max-w-md"
            {...withDefined('error', over(values.signatoryLabel.length, LABEL_MAX) ?? serverFieldText(saver.error, ['signatoryLabel']))}
          >
            <Input
              value={values.signatoryLabel}
              placeholder={t('settings:print.signatoryLabel.default')}
              onChange={(e) => set('signatoryLabel', e.target.value)}
            />
          </FormField>
        ) : null}
      </fieldset>
      </FormSection>

      <FormSection title={t('settings:print.section.payment')}>
        <fieldset className="flex flex-col gap-4" disabled={!canEdit}>
          <FormField
            id="settings-upiId"
            label={t('settings:print.upiId.label')}
            hint={t('settings:print.upiId.hint')}
            className="max-w-md"
            {...withDefined('error', upiInvalid ? t('settings:print.upiId.invalid') : serverFieldText(saver.error, ['upiId']))}
          >
            <Input
              value={values.upiId}
              maxLength={UPI_ID_MAX}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              placeholder={t('settings:print.upiId.placeholder')}
              onChange={(e) => set('upiId', e.target.value)}
            />
          </FormField>
        </fieldset>
      </FormSection>

      <FormSection title={t('settings:print.section.text')}>
        <fieldset className="flex flex-col gap-4" disabled={!canEdit}>
        <div className="flex flex-col gap-1">
          <FormField id="settings-terms" label={t('settings:print.terms.label')} {...withDefined('error', over(values.terms.length, TERMS_MAX) ?? serverFieldText(saver.error, ['terms']))}>
            <Textarea rows={5} value={values.terms} onChange={(e) => set('terms', e.target.value)} />
          </FormField>
          <Counter used={values.terms.length} max={TERMS_MAX} />
        </div>
        <div className="flex flex-col gap-1">
          <FormField id="settings-footer" label={t('settings:print.footer.label')} {...withDefined('error', over(values.footer.length, FOOTER_MAX) ?? serverFieldText(saver.error, ['footer']))}>
            <Textarea rows={3} value={values.footer} onChange={(e) => set('footer', e.target.value)} />
          </FormField>
          <Counter used={values.footer.length} max={FOOTER_MAX} />
        </div>
      </fieldset>
      </FormSection>

      <FormSection title={t('settings:print.section.review')}>
        <fieldset className="flex flex-col gap-4" disabled={!canEdit}>
        <Checkbox
          label={t('settings:print.watermark.label')}
          hint={t('settings:print.watermark.hint')}
          checked={values.watermarkPendingReview}
          onChange={(e) => set('watermarkPendingReview', e.target.checked)}
        />
      </fieldset>
      </FormSection>

    </SettingsFormCard>
    <PrintPreview body={invalid ? null : body} />
    </div>
  );
}
