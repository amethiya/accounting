import type { BillingSettingsView } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { CardsLoading, LoadFailed, PlansFrame } from './PlansFrame.js';
import { BILLING_KEY } from '../../entities/billing/index.js';
import { getBillingSettings, saveBillingSettings } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, FormActions, FormField, FormGrid, Input, SectionCard, Textarea, toast } from '../../shared/ui/index.js';

const KEY = [...BILLING_KEY, 'settings'];

/** `/plans/settings`: what is printed on bills, tax, payment terms and how to pay. */
export function BillingSettingsPage() {
  const query = useQuery({ queryKey: KEY, queryFn: ({ signal }) => getBillingSettings(signal) });
  return (
    <PlansFrame tab="settings">
      {query.data ? <SettingsForm key={query.data.version} settings={query.data} /> : query.isError ? <LoadFailed query={query} /> : <CardsLoading />}
    </PlansFrame>
  );
}

const TEXT_FIELDS = ['sellerName', 'sellerAddress', 'sellerTaxId', 'taxLabel', 'taxRate', 'paymentInstructions'] as const;
type TextField = (typeof TEXT_FIELDS)[number];

function SettingsForm({ settings }: { settings: BillingSettingsView }) {
  const { t } = useAppTranslation('plans');
  const queryClient = useQueryClient();
  const canEdit = usePermission('plans.approve');
  const [text, setText] = useState(() => Object.fromEntries(TEXT_FIELDS.map((k) => [k, settings[k] ?? ''])) as Record<TextField, string>);
  const [prefix, setPrefix] = useState(settings.numberPrefix);
  const [terms, setTerms] = useState(String(settings.paymentTermsDays));
  const [grace, setGrace] = useState(String(settings.graceDays));
  const [tried, setTried] = useState(false);

  const within = (value: string, max: number) => /^\d{1,3}$/.test(value.trim()) && Number(value) <= max;
  const rate = text.taxRate.trim();
  const taxOk = (text.taxLabel.trim() === '') === (rate === '') && (rate === '' || /^\d{1,2}(\.\d{1,2})?$/.test(rate));
  const prefixOk = /^[A-Z0-9][A-Z0-9/-]{0,9}$/.test(prefix.trim());
  const valid = taxOk && prefixOk && within(terms, 90) && within(grace, 180);
  const orNull = (key: TextField) => text[key].trim() || null;
  const save = useMutation({
    mutationFn: () =>
      saveBillingSettings({
        version: settings.version,
        numberPrefix: prefix.trim(),
        paymentTermsDays: Number(terms),
        graceDays: Number(grace),
        sellerName: orNull('sellerName'),
        sellerAddress: orNull('sellerAddress'),
        sellerTaxId: orNull('sellerTaxId'),
        taxLabel: orNull('taxLabel'),
        taxRate: orNull('taxRate'),
        paymentInstructions: orNull('paymentInstructions'),
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(KEY, saved);
      toast({ tone: 'success', title: t('settings.saved') });
    },
  });
  const field = Object.fromEntries(TEXT_FIELDS.map((key) => [key, { value: text[key], onChange: (e: { target: { value: string } }) => setText((d) => ({ ...d, [key]: e.target.value })) }])) as Record<TextField, { value: string; onChange: (e: { target: { value: string } }) => void }>;
  const err = (ok: boolean, message: string) => (tried && !ok ? { error: message } : {});

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (valid) save.mutate();
      }}
    >
      {save.error ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
      <Alert tone="info" title={t('settings.newBills')} />
      <fieldset disabled={!canEdit} className="contents">
        <SectionCard title={t('settings.seller')}>
          <div className="flex flex-col gap-4">
            <FormGrid>
              <FormField label={t('settings.sellerName')}>
                <Input maxLength={200} {...field.sellerName} />
              </FormField>
              <FormField label={t('settings.sellerTaxId')}>
                <Input maxLength={30} {...field.sellerTaxId} />
              </FormField>
            </FormGrid>
            <FormField label={t('settings.sellerAddress')}>
              <Textarea rows={2} maxLength={500} {...field.sellerAddress} />
            </FormField>
          </div>
        </SectionCard>
        <SectionCard title={t('settings.tax')} description={t('settings.taxHint')}>
          <FormGrid>
            <FormField label={t('settings.taxLabel')} hint={t('settings.taxLabelHint')} {...err(taxOk, t('settings.taxError'))}>
              <Input maxLength={30} {...field.taxLabel} />
            </FormField>
            <FormField label={t('settings.taxRate')} {...err(taxOk, t('settings.taxError'))}>
              <Input inputMode="decimal" {...field.taxRate} />
            </FormField>
          </FormGrid>
        </SectionCard>
        <SectionCard title={t('settings.terms')}>
          <div className="flex flex-col gap-4">
            <FormGrid columns={3}>
              <FormField label={t('settings.numberPrefix')} required {...err(prefixOk, t('settings.prefixError'))}>
                <Input value={prefix} maxLength={10} onChange={(e) => setPrefix(e.target.value)} />
              </FormField>
              <FormField label={t('settings.paymentTerms')} required {...err(within(terms, 90), t('settings.daysError'))}>
                <Input inputMode="numeric" value={terms} onChange={(e) => setTerms(e.target.value)} />
              </FormField>
              <FormField label={t('settings.grace')} required hint={t('settings.graceHint')} {...err(within(grace, 180), t('settings.daysError'))}>
                <Input inputMode="numeric" value={grace} onChange={(e) => setGrace(e.target.value)} />
              </FormField>
            </FormGrid>
            <FormField label={t('settings.instructions')} hint={t('settings.instructionsHint')}>
              <Textarea rows={3} maxLength={1000} {...field.paymentInstructions} />
            </FormField>
            <div className="text-sm">
              <p className="font-medium text-text">{t('settings.online')}</p>
              <p className="text-text-muted">{t(settings.onlinePayment === 'test' ? 'settings.onlineTest' : 'settings.onlineOff')}</p>
            </div>
          </div>
        </SectionCard>
      </fieldset>
      {canEdit ? (
        <FormActions
          end={
            <Button type="submit" loading={save.isPending}>
              {t('settings.save')}
            </Button>
          }
        />
      ) : null}
    </form>
  );
}
