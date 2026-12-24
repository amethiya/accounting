import type { BillingSettingsView } from '@books/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { CardsLoading, LoadFailed, PlansFrame, useSeller } from './PlansFrame.js';
import { BILLING_KEY } from '../../entities/billing/index.js';
import { getBillingSettings, listPlanCandidates, saveBillingSettings } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Card, Form, toast } from '../../shared/ui/index.js';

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

function toValues(settings: BillingSettingsView) {
  return {
    sellerName: settings.sellerName ?? '',
    sellerTaxId: settings.sellerTaxId ?? '',
    sellerAddress: settings.sellerAddress ?? '',
    houseCompanyId: settings.houseCompany?.id ?? '',
    taxLabel: settings.taxLabel ?? '',
    taxRate: settings.taxRate ?? '',
    numberPrefix: settings.numberPrefix,
    paymentTermsDays: String(settings.paymentTermsDays),
    graceDays: String(settings.graceDays),
    paymentInstructions: settings.paymentInstructions ?? '',
  };
}
type Values = ReturnType<typeof toValues>;

const orNull = (text: string) => text.trim() || null;

function SettingsForm({ settings }: { settings: BillingSettingsView }) {
  const { t } = useAppTranslation('plans');
  const queryClient = useQueryClient();
  const canEdit = usePermission('plans.approve');
  const isPartner = useSeller() === 'partner';
  const house = settings.houseCompany;

  /** The tax's name and its rate belong together: both, or neither. */
  const taxRule = (_: unknown, { taxLabel, taxRate }: Values) => ((taxLabel.trim() === '') === (taxRate.trim() === '') ? undefined : t('settings.taxError'));

  return (
    <Card className="p-4 pb-0 sm:px-6 sm:pt-6">
      <Form
        actions="bar"
        className="pb-4"
        readOnly={!canEdit}
        submitLabel={t('settings.save')}
        initialValues={toValues(settings)}
        toBody={(values) => ({
          version: settings.version,
          sellerName: orNull(values.sellerName),
          sellerTaxId: orNull(values.sellerTaxId),
          sellerAddress: orNull(values.sellerAddress),
          houseCompanyId: orNull(values.houseCompanyId),
          taxLabel: orNull(values.taxLabel),
          taxRate: orNull(values.taxRate),
          numberPrefix: values.numberPrefix.trim(),
          paymentTermsDays: Number(values.paymentTermsDays),
          graceDays: Number(values.graceDays),
          paymentInstructions: orNull(values.paymentInstructions),
        })}
        onSubmit={async (body: Parameters<typeof saveBillingSettings>[0]) => {
          const saved = await saveBillingSettings(body);
          toast({ tone: 'success', title: t('settings.saved') });
          queryClient.setQueryData(KEY, saved);
        }}
        notice={<Alert tone="info" title={t('settings.newBills')} />}
        sections={[
          {
            title: t('settings.seller'),
            fields: [
              { name: 'sellerName', type: 'text', label: t('settings.sellerName'), validation: { maxLength: 200 } },
              { name: 'sellerTaxId', type: 'text', label: t('settings.sellerTaxId'), validation: { maxLength: 30 } },
              { name: 'sellerAddress', type: 'textarea', label: t('settings.sellerAddress'), rows: 2, validation: { maxLength: 500 } },
            ],
          },
          {
            // M43: the partner's own company, where its fees become GST invoices (Q-PLAN-06 A).
            title: t('settings.house'),
            description: t('settings.houseHint'),
            show: () => isPartner,
            fields: [
              {
                name: 'houseCompanyId',
                type: 'combobox',
                label: t('settings.houseLabel'),
                hint: t('settings.houseNext'),
                placeholder: t('customers.pickPlaceholder'),
                clearable: true,
                selectedOption: house ? { value: house.id, label: house.name } : undefined,
                searchOptions: async (search, _values, signal) => (await listPlanCandidates('company', search.trim(), signal)).map((c) => ({ value: c.id, label: c.name })),
              },
            ],
          },
          {
            title: t('settings.tax'),
            description: t('settings.taxHint'),
            fields: [
              { name: 'taxLabel', type: 'text', label: t('settings.taxLabel'), hint: t('settings.taxLabelHint'), validation: { maxLength: 30, custom: taxRule } },
              { name: 'taxRate', type: 'percent', label: t('settings.taxRate'), validation: { max: '99.99', custom: taxRule } },
            ],
          },
          {
            title: t('settings.terms'),
            columns: 3,
            fields: [
              { name: 'numberPrefix', type: 'text', label: t('settings.numberPrefix'), required: true, validation: { maxLength: 10, pattern: /^[A-Z0-9][A-Z0-9/-]{0,9}$/, message: t('settings.prefixError') } },
              { name: 'paymentTermsDays', type: 'number', label: t('settings.paymentTerms'), required: true, validation: { max: 90 } },
              { name: 'graceDays', type: 'number', label: t('settings.grace'), hint: t('settings.graceHint'), required: true, validation: { max: 180 } },
              { name: 'paymentInstructions', type: 'textarea', label: t('settings.instructions'), hint: t('settings.instructionsHint'), rows: 3, validation: { maxLength: 1000 } },
            ],
            content: () => (
              <div className="text-sm">
                <p className="font-medium text-text">{t('settings.online')}</p>
                <p className="text-text-muted">{t(settings.onlinePayment === 'test' ? 'settings.onlineTest' : 'settings.onlineOff')}</p>
              </div>
            ),
          },
        ]}
      />
    </Card>
  );
}
