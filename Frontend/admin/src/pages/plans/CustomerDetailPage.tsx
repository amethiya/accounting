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
import {
  Alert, Button, ConfirmDialog, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, RadioCards, SectionCard, Select, toast,
} from '../../shared/ui/index.js';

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
  const { t } = useAppTranslation(['plans', 'common']);
  const text = usePlanText();
  const [planId, setPlanId] = useState('');
  const [when, setWhen] = useState<'now' | 'renewal'>('renewal');
  const [tried, setTried] = useState(false);
  const plans = useQuery({ queryKey: [...BILLING_KEY, 'plans'], queryFn: ({ signal }) => listPlans(signal) });
  const options = (plans.data ?? []).filter((p) => p.status === 'active' && p.audience === subscription.subject.type && p.id !== subscription.plan.id);
  const onTrial = subscription.currentPeriodEnd === null;
  const save = useMutation({
    mutationFn: () => changeSubscriptionPlan(subscription.id, { version: subscription.version, planId, when: onTrial ? 'now' : when }),
    onSuccess: useSaved(subscription, onClose),
  });
  return (
    <Dialog open onOpenChange={(open) => (open || save.isPending ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('plans:detail.changeTitle')}</DialogTitle>
          <DialogDescription>{subscription.subject.name}</DialogDescription>
        </DialogHeader>
        {save.error ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
        {plans.isSuccess && options.length === 0 ? <Alert tone="warning" title={t('plans:customers.noPlans')} /> : null}
        <FormField label={t('plans:customers.pickPlan')} required {...(tried && !planId ? { error: t('plans:customers.required') } : {})}>
          <Select value={planId} onValueChange={setPlanId} disabled={options.length === 0} options={options.map((p) => ({ value: p.id, label: `${p.name}: ${text.price(p)}` }))} />
        </FormField>
        {onTrial ? null : (
          <RadioCards
            aria-label={t('plans:detail.when')}
            value={when}
            onValueChange={(v) => setWhen(v as 'now' | 'renewal')}
            options={[
              { value: 'renewal', label: t('plans:detail.whenRenewal'), description: t('plans:detail.whenRenewalHint') },
              { value: 'now', label: t('plans:detail.whenNow'), description: t('plans:detail.whenNowHint') },
            ]}
          />
        )}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('common:actions.cancel')}
          </Button>
          <Button
            loading={save.isPending}
            onClick={() => {
              setTried(true);
              if (planId) save.mutate();
            }}
          >
            {t('plans:detail.changePlan')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ExtendTrialDialog({ subscription, onClose }: { subscription: SubscriptionDetail; onClose: () => void }) {
  const { t } = useAppTranslation(['plans', 'common']);
  const [days, setDays] = useState('7');
  const [bad, setBad] = useState(false);
  const save = useMutation({ mutationFn: () => extendSubscriptionTrial(subscription.id, subscription.version, Number(days)), onSuccess: useSaved(subscription, onClose) });
  return (
    <Dialog open onOpenChange={(open) => (open || save.isPending ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('plans:detail.extendTitle')}</DialogTitle>
          <DialogDescription>{subscription.subject.name}</DialogDescription>
        </DialogHeader>
        {save.error ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
        <FormField label={t('plans:detail.extendDays')} required {...(bad ? { error: t('plans:detail.extendError') } : {})}>
          <Input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
        </FormField>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('common:actions.cancel')}
          </Button>
          <Button
            loading={save.isPending}
            onClick={() => {
              const ok = /^\d{1,2}$/.test(days.trim()) && Number(days) >= 1 && Number(days) <= 90;
              setBad(!ok);
              if (ok) save.mutate();
            }}
          >
            {t('plans:detail.extend')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
