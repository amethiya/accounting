import type { SubscriptionDetail } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import type { SimpleAction } from './actionsFor.js';
import { actionsFor } from './actionsFor.js';
import { BillActions } from './BillActions.js';
import { CardsLoading, LoadFailed, PlansFrame } from './PlansFrame.js';
import { BILLING_KEY, BillCards, StateChip, SubscriptionFacts, UsageList, usePlanText } from '../../entities/billing/index.js';
import { changeSubscriptionPlan, endSubscription, extendSubscriptionTrial, getSubscription, listPlans, runSubscriptionAction } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, ConfirmDialog, FormDialog, SectionCard, toast } from '../../shared/ui/index.js';

/** `/plans/customers/:subscriptionId`. */
export function CustomerDetailPage() {
  const { subscriptionId = '' } = useParams();
  const { t } = useAppTranslation('plans');
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const canAssign = usePermission('plans.edit');
  const key = [...BILLING_KEY, 'subscription', subscriptionId];
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => getSubscription(subscriptionId, signal) });
  const [dialog, setDialog] = useState<SimpleAction | 'change' | 'extend' | null>(null);
  const s = query.data;

  const run = useMutation({
    mutationFn: (action: SimpleAction) => (action === 'end' ? endSubscription(s!.id, s!.version).then(() => null) : runSubscriptionAction(s!.id, action, s!.version)),
    onSuccess: (updated) => {
      if (updated) queryClient.setQueryData(key, updated);
      else navigate('/plans/customers', { replace: true });
      void queryClient.invalidateQueries({ queryKey: BILLING_KEY });
      toast({ tone: 'success', title: t('detail.done') });
    },
    onSettled: () => setDialog(null),
  });

  if (!s) return <PlansFrame tab="customers">{query.isError ? <LoadFailed query={query} /> : <CardsLoading />}</PlansFrame>;
  const allowed = actionsFor(s);
  const simple = dialog === 'activate' || dialog === 'cancel' || dialog === 'resume' || dialog === 'end' ? dialog : null;

  return (
    <PlansFrame tab="customers" title={s.subject.name}>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Link to="/plans/customers" className="text-primary hover:underline">
          {t('customers.back')}
        </Link>
        <StateChip state={s.state} />
      </div>
      <Alert tone={s.readOnly ? 'danger' : s.state === 'past_due' ? 'warning' : 'info'} title={t(`stateHelp.${s.state}`)} />
      {run.error ? <Alert tone="danger" title={translateApiError(run.error)} /> : null}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SectionCard title={t('detail.planTitle')}>
          <div className="flex flex-col gap-4">
            <SubscriptionFacts subscription={s} />
            {canAssign ? (
              <div className="flex flex-wrap gap-2" role="group" aria-label={t('detail.actions')}>
                {allowed.changePlan ? (
                  <Button size="sm" onClick={() => setDialog('change')}>
                    {t('detail.changePlan')}
                  </Button>
                ) : null}
                {allowed.extend ? (
                  <Button size="sm" variant="secondary" onClick={() => setDialog('extend')}>
                    {t('detail.extend')}
                  </Button>
                ) : null}
                {allowed.simple.map((action) => (
                  <Button key={action} size="sm" variant={action === 'end' || action === 'cancel' ? 'outline' : 'secondary'} onClick={() => setDialog(action)}>
                    {t(`detail.${action}`)}
                  </Button>
                ))}
              </div>
            ) : null}
          </div>
        </SectionCard>
        <SectionCard title={t('detail.usageTitle')}>
          <UsageList usage={s.usage} />
        </SectionCard>
      </div>
      <SectionCard title={t('detail.billsTitle')}>
        <BillCards bills={s.invoices} actions={(bill) => <BillActions bill={bill} />} />
      </SectionCard>
      <ConfirmDialog
        open={simple !== null}
        onOpenChange={(open) => (open ? undefined : setDialog(null))}
        tone={simple === 'cancel' || simple === 'end' ? 'danger' : 'default'}
        title={simple ? t(`detail.${simple}Title`) : ''}
        description={simple ? t(`detail.${simple}Text`) : ''}
        {...(simple ? { confirmLabel: t(`detail.${simple}`) } : {})}
        cancelLabel={t('detail.back')}
        pending={run.isPending}
        onConfirm={() => (simple ? run.mutate(simple) : undefined)}
      />
      {dialog === 'change' ? <ChangePlanDialog subscription={s} onClose={() => setDialog(null)} /> : null}
      {dialog === 'extend' ? <ExtendTrialDialog subscription={s} onClose={() => setDialog(null)} /> : null}
    </PlansFrame>
  );
}

function useSaved(subscription: SubscriptionDetail, onClose: () => void) {
  const { t } = useAppTranslation('plans');
  const queryClient = useQueryClient();
  return (updated: SubscriptionDetail) => {
    queryClient.setQueryData([...BILLING_KEY, 'subscription', subscription.id], updated);
    void queryClient.invalidateQueries({ queryKey: BILLING_KEY });
    toast({ tone: 'success', title: t('detail.done') });
    onClose();
  };
}

function ChangePlanDialog({ subscription, onClose }: { subscription: SubscriptionDetail; onClose: () => void }) {
  const { t } = useAppTranslation('plans');
  const text = usePlanText();
  const saved = useSaved(subscription, onClose);
  const plans = useQuery({ queryKey: [...BILLING_KEY, 'plans'], queryFn: ({ signal }) => listPlans(signal) });
  const options = (plans.data ?? []).filter((p) => p.status === 'active' && p.audience === subscription.subject.type && p.id !== subscription.plan.id);
  const onTrial = subscription.currentPeriodEnd === null;
  return (
    <FormDialog
      onClose={onClose}
      title={t('detail.changeTitle')}
      description={subscription.subject.name}
      submitLabel={t('detail.changePlan')}
      notice={plans.isSuccess && options.length === 0 ? <Alert tone="warning" title={t('customers.noPlans')} /> : null}
      initialValues={{ planId: '', when: (onTrial ? 'now' : 'renewal') as 'now' | 'renewal' }}
      onSubmit={async (_, { values }) => saved(await changeSubscriptionPlan(subscription.id, { version: subscription.version, ...values }))}
      fields={[
        {
          name: 'planId',
          type: 'select',
          label: t('customers.pickPlan'),
          required: t('customers.required'),
          disabled: options.length === 0,
          options: options.map((p) => ({ value: p.id, label: `${p.name}: ${text.price(p)}` })),
        },
        {
          name: 'when',
          type: 'radioCards',
          label: t('detail.when'),
          show: () => !onTrial,
          options: [
            { value: 'renewal', label: t('detail.whenRenewal'), description: t('detail.whenRenewalHint') },
            { value: 'now', label: t('detail.whenNow'), description: t('detail.whenNowHint') },
          ],
        },
      ]}
    />
  );
}

function ExtendTrialDialog({ subscription, onClose }: { subscription: SubscriptionDetail; onClose: () => void }) {
  const { t } = useAppTranslation('plans');
  const saved = useSaved(subscription, onClose);
  return (
    <FormDialog
      onClose={onClose}
      title={t('detail.extendTitle')}
      description={subscription.subject.name}
      submitLabel={t('detail.extend')}
      initialValues={{ days: '7' }}
      onSubmit={async (_, { values }) => saved(await extendSubscriptionTrial(subscription.id, subscription.version, Number(values.days)))}
      fields={[{ name: 'days', type: 'number', label: t('detail.extendDays'), required: t('detail.extendError'), validation: { min: 1, max: 90, message: t('detail.extendError') } }]}
    />
  );
}
