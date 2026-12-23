import type { BillingOverview, PlanOffer } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Wallet } from 'lucide-react';
import { useState } from 'react';

import { BillCards, StateChip, SubscriptionFacts, UsageList, usePlanText } from '../../entities/billing/index.js';
import { billingKeys, cancelPlan, choosePlan, getBilling, payBill } from '../../shared/api/billing.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useCompanyKey } from '../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, ApiErrorState, Button, ConfirmDialog, EmptyState, PageHeader, SectionCard, Skeleton, StatusChip, toast } from '../../shared/ui/index.js';

/** Settings, Plan and billing (T-2203): this company's plan, what it uses, and its bills. */
export function SettingsBillingPage() {
  const { t } = useAppTranslation('billing');
  const queryKey = billingKeys.overview(useCompanyKey());
  // The payment page replaces this one, so coming back must show the bill as paid.
  const { via } = useActingContext();
  // An accountant in the client's books sees neither the plan nor its bills; the server refuses too.
  const clientSide = via?.scopeType === 'company' || via?.scopeType === 'platform';
  const query = useQuery({ queryKey, queryFn: ({ signal }) => getBilling(signal), enabled: clientSide, staleTime: 0, refetchOnWindowFocus: 'always' });
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('mine.title')} description={t('mine.description')} />
      {!clientSide ? (
        <EmptyState icon={Wallet} title={t('mine.clientOnly')} description={t('mine.clientOnlyHint')} />
      ) : query.data ? (
        <BillingContent overview={query.data} queryKey={queryKey} />
      ) : query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('mine.load')} />
      ) : (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-7 w-1/3" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}
    </div>
  );
}

function BillingContent({ overview, queryKey }: { overview: BillingOverview; queryKey: readonly unknown[] }) {
  const { t } = useAppTranslation('billing');
  const text = usePlanText();
  const queryClient = useQueryClient();
  const canEdit = usePermission('settings.edit');
  const [picking, setPicking] = useState<PlanOffer | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const s = overview.subscription;

  const change = useMutation({
    mutationFn: (offer: PlanOffer | null) => (offer ? choosePlan(s!.version, offer.id) : cancelPlan(s!.version)),
    onSuccess: (updated, offer) => {
      queryClient.setQueryData(queryKey, updated);
      void queryClient.invalidateQueries({ queryKey: ['entitlements'] });
      toast({ tone: 'success', title: t(offer ? 'mine.picked' : 'detail.done') });
    },
    onSettled: () => {
      setPicking(null);
      setCancelling(false);
    },
  });
  const pay = useMutation({ mutationFn: payBill, onSuccess: (url) => window.location.assign(url) });

  if (!s) {
    return overview.managedByPartner ? (
      <EmptyState icon={Wallet} title={t('mine.byPartner', { partner: overview.managedByPartner })} description={t('mine.byPartnerHint')} />
    ) : (
      <EmptyState icon={Wallet} title={t('mine.none')} description={t('mine.noneHint')} />
    );
  }
  const open = s.invoices.filter((b) => b.status === 'open');
  const waiting = open.find((b) => b.kind === 'activation');
  // Cancelled, and then stopped over an unpaid bill: that bill comes first.
  const canPick = canEdit && !(s.cancelled && s.state === 'suspended');
  const failure = change.error ?? pay.error;

  return (
    <>
      <Alert tone={s.readOnly ? 'danger' : s.state === 'past_due' ? 'warning' : 'info'} title={t(`stateHelp.${s.state}`)} />
      {waiting ? <Alert tone="warning" title={t('mine.waiting', { number: waiting.number })} /> : null}
      {failure ? <Alert tone="danger" title={translateApiError(failure)} /> : null}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <SectionCard title={t('mine.current')} actions={<StateChip state={s.state} />}>
          <div className="flex flex-col gap-4">
            <SubscriptionFacts subscription={s} />
            {canEdit && !s.cancelled ? (
              <div>
                <Button size="sm" variant="outline" onClick={() => setCancelling(true)}>
                  {t('mine.cancel')}
                </Button>
              </div>
            ) : null}
          </div>
        </SectionCard>
        <SectionCard title={t('detail.usageTitle')}>
          <UsageList usage={s.usage} />
        </SectionCard>
      </div>
      <SectionCard title={t('detail.billsTitle')}>
        <div className="flex flex-col gap-4">
          {open.length > 0 && overview.paymentInstructions ? (
            <div className="rounded-md border border-border bg-surface-muted p-4 text-sm">
              <p className="font-medium text-text">{t('mine.howToPay')}</p>
              <p className="whitespace-pre-line text-text-muted">{overview.paymentInstructions}</p>
            </div>
          ) : null}
          {open.length > 0 && overview.onlinePayment === 'test' ? <p className="text-sm text-text-muted">{t('mine.testNote')}</p> : null}
          <BillCards
            bills={s.invoices}
            actions={(bill) =>
              bill.status === 'open' && overview.onlinePayment !== 'off' && canEdit ? (
                <Button size="sm" loading={pay.isPending && pay.variables === bill.id} onClick={() => pay.mutate(bill.id)}>
                  {t('mine.pay')}
                </Button>
              ) : null
            }
          />
        </div>
      </SectionCard>
      {overview.offers.length > 0 ? (
        <SectionCard title={t('mine.choose')}>
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {overview.offers.map((offer) => {
              const current = offer.id === s.plan.id && s.currentPeriodEnd !== null;
              return (
                <li key={offer.id} className="flex flex-col gap-3 rounded-lg border border-border p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-text">{offer.name}</h3>
                    {current ? <StatusChip tone="primary">{t('mine.current')}</StatusChip> : null}
                  </div>
                  <p className="font-medium tabular-nums text-text">{text.price(offer)}</p>
                  {offer.description ? <p className="text-sm text-text-muted">{offer.description}</p> : null}
                  <ul className="flex flex-col gap-1 text-sm text-text-muted">
                    {offer.limits.map((l) => (
                      <li key={l.key}>
                        {text.limit(l.key)}: {l.value}
                      </li>
                    ))}
                    <li>{offer.features.map(text.feature).join(', ')}</li>
                  </ul>
                  {canPick && !(current && s.state === 'active' && !s.nextPlan) ? (
                    <Button className="mt-auto" size="sm" variant="secondary" onClick={() => setPicking(offer)}>
                      {t(current ? 'mine.keep' : 'mine.pick')}
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </SectionCard>
      ) : null}
      <ConfirmDialog
        open={picking !== null}
        onOpenChange={(o) => (o ? undefined : setPicking(null))}
        title={t('mine.pickTitle', { plan: picking?.name ?? '' })}
        description={t(overview.pickStarts === 'renewal' || picking?.id === s.plan.id ? 'mine.pickPaid' : 'mine.pickBill')}
        confirmLabel={t('mine.pick')}
        pending={change.isPending}
        onConfirm={() => (picking ? change.mutate(picking) : undefined)}
      />
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        tone="danger"
        title={t('detail.cancelTitle')}
        description={t('detail.cancelText')}
        confirmLabel={t('mine.cancel')}
        pending={change.isPending}
        onConfirm={() => change.mutate(null)}
      />
    </>
  );
}
