import type { BillingOverview, PlanOffer } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Wallet } from 'lucide-react';
import { useState } from 'react';

import { CardsLoading, LoadFailed } from './PlansFrame.js';
import { BILLING_KEY, BillCards, StateChip, SubscriptionFacts, UsageList, usePlanText } from '../../entities/billing/index.js';
import { cancelMyPlan, chooseMyPlan, getMyBilling, payMyBill } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, ConfirmDialog, EmptyState, PageContainer, PageHeader, SectionCard, StatusChip, toast } from '../../shared/ui/index.js';

const KEY = [...BILLING_KEY, 'mine'];

/** `/plans` for a partner: its own plan, use and bills. Selling plans to its clients comes with partner billing (M43). */
export function MyPlanPage() {
  const { t } = useAppTranslation('plans');
  const allowed = usePermission('plans.view');
  // The payment page opens in another tab, so what it changed is fetched when this one is looked at again.
  const query = useQuery({ queryKey: KEY, queryFn: ({ signal }) => getMyBilling(signal), enabled: allowed, refetchOnWindowFocus: 'always' });
  return (
    <PageContainer width="wide">
      <PageHeader icon={Wallet} title={t('mine.title')} description={t('mine.description')} />
      {!allowed ? (
        <EmptyState title={t('noAccess.title')} description={t('noAccess.description')} />
      ) : query.data ? (
        <MyPlan overview={query.data} />
      ) : query.isError ? (
        <LoadFailed query={query} />
      ) : (
        <CardsLoading />
      )}
    </PageContainer>
  );
}

function MyPlan({ overview }: { overview: BillingOverview }) {
  const { t } = useAppTranslation('plans');
  const text = usePlanText();
  const queryClient = useQueryClient();
  const canEdit = usePermission('plans.edit');
  const [picking, setPicking] = useState<PlanOffer | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const s = overview.subscription;

  const change = useMutation({
    mutationFn: (offer: PlanOffer | null) => (offer ? chooseMyPlan(s!.version, offer.id) : cancelMyPlan(s!.version)),
    onSuccess: (updated, offer) => {
      queryClient.setQueryData(KEY, updated);
      toast({ tone: 'success', title: t(offer ? 'mine.picked' : 'detail.done') });
    },
    onSettled: () => {
      setPicking(null);
      setCancelling(false);
    },
  });
  const pay = useMutation({ mutationFn: payMyBill, onSuccess: (url) => window.location.assign(url) });

  if (!s) return <EmptyState icon={Wallet} title={t('mine.none')} description={t('mine.noneHint')} />;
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
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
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
