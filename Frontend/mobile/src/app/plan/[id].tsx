import type { SubscriptionDetail } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { BillRow } from '../../features/platform/BillSheet';
import { planTone } from '../../features/platform/tones';
import { changePlan, extendTrial, planCustomer, plansOnSale } from '../../shared/api/endpoints';
import { errorText, platformText, useT } from '../../shared/i18n';
import { formatDate } from '../../shared/lib/dates';
import { compareMoney, formatMoney } from '../../shared/lib/money';
import { useAccess, useWorkspaceKey } from '../../shared/session/useAccess';
import { useBack } from '../../shared/session/useBack';
import { Button, Card, Chip, Choices, Empty, Failed, Loading, Notice, Row, Screen, Sheet, Txt } from '../../shared/ui';

interface FormProps {
  customer: SubscriptionDetail;
  onClose: () => void;
  onDone: (text: string) => void;
}
const DAYS = ['7', '15', '30', '60'] as const;

function useChange<V>(change: (value: V) => Promise<unknown>, done: () => void) {
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: change, onSuccess: done, onSettled: () => queryClient.invalidateQueries({ queryKey: [...key] }) });
}

function ExtendTrial({ customer, onClose, onDone }: FormProps) {
  const { t } = useT();
  const [days, setDays] = useState<(typeof DAYS)[number]>('15');
  const extend = useChange(
    () => extendTrial(customer.id, { version: customer.version, days: Number(days) }),
    () => onDone(t('platform.trialExtended', { count: Number(days) })),
  );
  return (
    <Sheet open title={t('platform.extendTrial')} busy={extend.isPending} onClose={onClose}>
      <Txt>{t('platform.extendBody', { name: customer.subject.name })}</Txt>
      <Choices label={t('platform.extendDays')} value={days} onChange={setDays} options={DAYS.map((d) => ({ key: d, label: t('platform.days', { count: Number(d) }) }))} />
      {extend.isError ? <Notice tone="danger">{errorText(extend.error)}</Notice> : null}
      <Button label={t('platform.extendTrial')} busy={extend.isPending} onPress={() => extend.mutate(undefined)} />
      <Button kind="plain" label={t('actions.cancel')} disabled={extend.isPending} onPress={onClose} />
    </Sheet>
  );
}

function ChangePlan({ customer, onClose, onDone }: FormProps) {
  const { t } = useT();
  const key = useWorkspaceKey();
  const plans = useQuery({ queryKey: [...key, 'plansOnSale'], queryFn: ({ signal }) => plansOnSale(signal) });
  const offers = (plans.data?.items ?? []).filter((p) => p.audience === customer.subject.type && p.id !== customer.plan.id);
  const [planId, setPlanId] = useState<string | null>(null);
  // Without a paid period there is no renewal to wait for.
  const [when, setWhen] = useState<'now' | 'renewal'>(customer.currentPeriodEnd ? 'renewal' : 'now');
  const change = useChange(
    (id: string) => changePlan(customer.id, { version: customer.version, planId: id, when }),
    () => onDone(t(when === 'now' ? 'platform.planChanged' : 'platform.planWillChange')),
  );
  return (
    <Sheet open title={t('platform.changePlan')} busy={change.isPending} onClose={onClose}>
      <Txt>{t('platform.changeBody', { name: customer.subject.name, plan: customer.plan.name })}</Txt>
      {plans.isPending ? (
        <Loading />
      ) : plans.isError ? (
        <Failed error={plans.error} onRetry={() => void plans.refetch()} />
      ) : offers.length === 0 ? (
        <Empty>{t('platform.noOtherPlan')}</Empty>
      ) : (
        <>
          <Choices label={t('platform.newPlan')} value={planId} onChange={setPlanId} options={offers.map((p) => ({ key: p.id, label: p.name }))} />
          {customer.currentPeriodEnd ? (
            <Choices
              label={t('platform.when')}
              value={when}
              onChange={setWhen}
              options={[
                { key: 'renewal', label: t('platform.whenRenewal', { date: formatDate(customer.currentPeriodEnd) }) },
                { key: 'now', label: t('platform.whenNow') },
              ]}
            />
          ) : null}
          <Txt as="small" color="textMuted">{t(when === 'now' ? 'platform.whenNowHint' : 'platform.whenRenewalHint')}</Txt>
          {change.isError ? <Notice tone="danger">{errorText(change.error)}</Notice> : null}
          <Button label={t('platform.changePlan')} busy={change.isPending} disabled={!planId} onPress={() => (planId ? change.mutate(planId) : undefined)} />
        </>
      )}
      <Button kind="plain" label={t('actions.cancel')} disabled={change.isPending} onPress={onClose} />
    </Sheet>
  );
}

/** What one customer has, pays and owes the platform. */
export default function PlanScreen() {
  const { t } = useT();
  const back = useBack('/(tabs)/plans');
  const { id } = useLocalSearchParams<{ id: string }>();
  const key = useWorkspaceKey();
  const { can } = useAccess();
  const [open, setOpen] = useState<'extend' | 'change' | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const query = useQuery({ queryKey: [...key, 'plan', id], queryFn: ({ signal }) => planCustomer(id, signal) });
  const c = query.data;
  const mayEdit = can('plans.edit');
  const onTrial = c?.state === 'trialing' || c?.state === 'trial_ended';
  const finish = (text: string) => {
    setOpen(null);
    setDone(text);
  };
  return (
    <Screen title={c?.subject.name ?? ''} onBack={back} onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
      {done ? <Notice tone="success">{done}</Notice> : null}
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <Failed error={query.error} onRetry={() => void query.refetch()} />
      ) : c ? (
        <>
          <Card>
            <Txt as="heading">{c.plan.name}</Txt>
            <Chip tone={planTone[c.state]} label={platformText(`state.${c.state}`)} />
            <Txt as="small" color="textMuted">{platformText(`stateHelp.${c.state}`)}</Txt>
            {onTrial && c.trialEndsAt ? <Row label={t('platform.trialUntil')} value={formatDate(c.trialEndsAt)} /> : null}
            {!onTrial && c.currentPeriodEnd ? <Row label={t('platform.paidUntil')} value={formatDate(c.currentPeriodEnd)} /> : null}
            {c.nextPlan ? <Row label={t('platform.nextPlan')} value={c.nextPlan.name} /> : null}
            {compareMoney(c.amountDue, '0') > 0 ? <Row label={t('platform.due')} value={formatMoney(c.amountDue)} strong /> : null}
          </Card>
          {mayEdit && onTrial ? <Button label={t('platform.extendTrial')} onPress={() => setOpen('extend')} /> : null}
          {mayEdit && !c.cancelled ? <Button kind="secondary" label={t('platform.changePlan')} onPress={() => setOpen('change')} /> : null}
          <Txt as="heading">{t('platform.bills')}</Txt>
          {c.invoices.length === 0 ? <Empty>{t('platform.noBills')}</Empty> : c.invoices.map((b) => <BillRow key={b.id} bill={b} onPaid={setDone} />)}
          {open === 'extend' ? <ExtendTrial customer={c} onClose={() => setOpen(null)} onDone={finish} /> : null}
          {open === 'change' ? <ChangePlan customer={c} onClose={() => setOpen(null)} onDone={finish} /> : null}
        </>
      ) : null}
    </Screen>
  );
}
