import { SUBSCRIPTION_BULK_MAX } from '@books/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { ClientTicks } from './ClientTicks.js';
import { BILLING_KEY, usePlanText } from '../../entities/billing/index.js';
import { givePlanToClients, listPlans } from '../../shared/api/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, FormDialog, toast } from '../../shared/ui/index.js';

/** M43: a partner ticks the clients that get a plan. The list holds 100 at a time; those done leave it, so the next 100 follow. */
export function GivePlanToClientsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useAppTranslation('plans');
  const text = usePlanText();
  const queryClient = useQueryClient();
  const plans = useQuery({ queryKey: [...BILLING_KEY, 'plans'], queryFn: ({ signal }) => listPlans(signal) });
  const sellable = (plans.data ?? []).filter((p) => p.status === 'active');
  const hasTrial = (planId: string) => (sellable.find((p) => p.id === planId)?.trialDays ?? 1) > 0;

  return (
    <FormDialog
      onClose={onClose}
      title={t('clients.title')}
      description={t('customers.giveHint')}
      submitLabel={t('customers.give')}
      notice={plans.isSuccess && sellable.length === 0 ? <Alert tone="warning" title={t('clients.noPlans')} /> : null}
      initialValues={{ planId: '', subjectIds: [] as string[], start: 'trial' as 'trial' | 'bill_now' }}
      // A plan with no trial can only be billed at once.
      derive={(patch) => (patch.planId && !hasTrial(patch.planId) ? { ...patch, start: 'bill_now' as const } : patch)}
      onSubmit={async (_, { values }) => {
        const count = await givePlanToClients(values);
        void queryClient.invalidateQueries({ queryKey: BILLING_KEY });
        toast({ tone: 'success', title: t('clients.given', { count }) });
        onClose();
      }}
      fields={[
        {
          name: 'planId',
          type: 'select',
          label: t('customers.pickPlan'),
          required: t('customers.required'),
          disabled: sellable.length === 0,
          options: sellable.map((p) => ({ value: p.id, label: `${p.name}: ${text.price(p)}` })),
        },
        {
          name: 'subjectIds',
          type: 'custom',
          label: t('clients.search'),
          hint: ({ subjectIds }) => t('clients.picked', { count: subjectIds.length }),
          required: t('clients.picked', { count: 0 }),
          validation: { custom: (ids) => ((ids as string[]).length > SUBSCRIPTION_BULK_MAX ? t('clients.tooMany', { max: SUBSCRIPTION_BULK_MAX }) : undefined) },
          render: ({ value, onChange }) => <ClientTicks value={value as string[]} onChange={onChange} />,
        },
        {
          name: 'start',
          type: 'radioCards',
          label: t('customers.start'),
          options: ({ planId }) => [
            { value: 'trial', label: t('customers.startTrial'), description: t('customers.startTrialHint'), disabled: !hasTrial(planId) },
            { value: 'bill_now', label: t('customers.startBill'), description: t('customers.startBillHint') },
          ],
        },
      ]}
    />
  );
}
