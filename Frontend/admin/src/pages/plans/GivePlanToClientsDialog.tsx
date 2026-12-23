import { SUBSCRIPTION_BULK_MAX } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';

import { BILLING_KEY, usePlanText } from '../../entities/billing/index.js';
import { givePlanToClients, listClientsWithoutPlan, listPlans } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import {
  Alert, Button, Checkbox, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, RadioCards, Select, Spinner, toast,
} from '../../shared/ui/index.js';

/** M43: a partner ticks the clients that get a plan. The list holds 100 at a time; those done leave it, so the next 100 follow. */
export function GivePlanToClientsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useAppTranslation(['plans', 'common']);
  const text = usePlanText();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [planId, setPlanId] = useState('');
  const [start, setStart] = useState<'trial' | 'bill_now'>('trial');
  const [tried, setTried] = useState(false);
  const q = useDeferredValue(search.trim());
  const clients = useQuery({ queryKey: [...BILLING_KEY, 'clients-without-plan', q], queryFn: ({ signal }) => listClientsWithoutPlan(q, signal), placeholderData: (previous) => previous });
  const plans = useQuery({ queryKey: [...BILLING_KEY, 'plans'], queryFn: ({ signal }) => listPlans(signal) });
  const sellable = (plans.data ?? []).filter((p) => p.status === 'active');
  const plan = sellable.find((p) => p.id === planId);
  const hasTrial = plan === undefined || plan.trialDays > 0;
  const startWith = hasTrial ? start : 'bill_now';
  const shown = clients.data?.items ?? [];
  const allShown = shown.length > 0 && shown.every((c) => picked.has(c.id));
  const tooMany = picked.size > SUBSCRIPTION_BULK_MAX;

  const toggle = (ids: string[], on: boolean) => {
    const next = new Set(picked);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    setPicked(next);
  };
  const give = useMutation({
    mutationFn: () => givePlanToClients({ subjectIds: [...picked], planId, start: startWith }),
    onSuccess: (count) => {
      void queryClient.invalidateQueries({ queryKey: BILLING_KEY });
      toast({ tone: 'success', title: t('plans:clients.given', { count }) });
      onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(open) => (open || give.isPending ? undefined : onClose())}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('plans:clients.title')}</DialogTitle>
          <DialogDescription>{t('plans:customers.giveHint')}</DialogDescription>
        </DialogHeader>
        {give.error ? <Alert tone="danger" title={translateApiError(give.error)} /> : null}
        {plans.isSuccess && sellable.length === 0 ? <Alert tone="warning" title={t('plans:clients.noPlans')} /> : null}
        <FormField label={t('plans:customers.pickPlan')} required {...(tried && !planId ? { error: t('plans:customers.required') } : {})}>
          <Select value={planId} onValueChange={setPlanId} disabled={sellable.length === 0} options={sellable.map((p) => ({ value: p.id, label: `${p.name}: ${text.price(p)}` }))} />
        </FormField>
        <FormField label={t('plans:clients.search')}>
          <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </FormField>
        {clients.isError ? (
          <Alert tone="danger" title={translateApiError(clients.error)} />
        ) : clients.isPending ? (
          <Spinner />
        ) : shown.length === 0 ? (
          <p className="text-sm text-text-muted">{t(q === '' ? 'plans:clients.none' : 'plans:customers.noMatch')}</p>
        ) : (
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">{t('plans:clients.legend')}</legend>
            <label className="flex items-center gap-3 border-b border-border pb-2 text-sm font-medium text-text">
              <Checkbox checked={allShown} onChange={(e) => toggle(shown.map((c) => c.id), e.target.checked)} />
              {t('plans:clients.all', { shown: shown.length, total: clients.data.total })}
            </label>
            <ul className="flex max-h-56 flex-col gap-2 overflow-y-auto py-1">
              {shown.map((c) => (
                <li key={c.id}>
                  <label className="flex items-center gap-3 text-sm text-text">
                    <Checkbox checked={picked.has(c.id)} onChange={(e) => toggle([c.id], e.target.checked)} />
                    {c.name}
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        <p role="status" className={tooMany || (tried && picked.size === 0) ? 'text-sm text-danger' : 'text-sm text-text-muted'}>
          {tooMany ? t('plans:clients.tooMany', { max: SUBSCRIPTION_BULK_MAX }) : t('plans:clients.picked', { count: picked.size })}
        </p>
        <RadioCards
          aria-label={t('plans:customers.start')}
          value={startWith}
          onValueChange={(v) => setStart(v as 'trial' | 'bill_now')}
          options={[
            { value: 'trial', label: t('plans:customers.startTrial'), description: t('plans:customers.startTrialHint'), disabled: !hasTrial },
            { value: 'bill_now', label: t('plans:customers.startBill'), description: t('plans:customers.startBillHint') },
          ]}
        />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={give.isPending}>
            {t('common:actions.cancel')}
          </Button>
          <Button
            loading={give.isPending}
            onClick={() => {
              setTried(true);
              if (planId && picked.size > 0 && !tooMany) give.mutate();
            }}
          >
            {t('plans:customers.give')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
