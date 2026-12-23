import type { PlanAudience, SubscriptionState, SubscriptionSummary } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, SearchX, Users } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { GivePlanToClientsDialog } from './GivePlanToClientsDialog.js';
import { LoadFailed, PlansFrame, useSeller } from './PlansFrame.js';
import { BILLING_KEY, StateChip, usePlanText } from '../../entities/billing/index.js';
import { createSubscription, listPlanCandidates, listPlans, listSubscriptions } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import {
  Alert, Button, Combobox, DataTable, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, EmptyState, FilterBar, FormField, Pagination, RadioCards, Select, toast,
} from '../../shared/ui/index.js';
import type { DataTableProps } from '../../shared/ui/index.js';

const STATES: SubscriptionState[] = ['trialing', 'trial_ended', 'active', 'past_due', 'suspended', 'cancelled', 'ended'];
const ANY = 'any';

/** `/plans/customers`: who has which plan, and until when. */
export function CustomersPage() {
  const { t } = useAppTranslation('plans');
  const navigate = useNavigate();
  const isPartner = useSeller() === 'partner';
  const canAssign = usePermission('plans.edit');
  const [search, setSearch] = useState('');
  // The home page links here with a filter already set.
  const [linked] = useSearchParams();
  const [state, setState] = useState<SubscriptionState | typeof ANY>(STATES.find((s) => s === linked.get('state')) ?? ANY);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [giving, setGiving] = useState(false);
  const q = useDeferredValue(search.trim());
  const params = { page, pageSize, search: q, ...(state === ANY ? {} : { state }) };
  const query = useQuery({ queryKey: [...BILLING_KEY, 'subscriptions', params], queryFn: ({ signal }) => listSubscriptions(params, signal), placeholderData: (previous) => previous });
  const filtered = q !== '' || state !== ANY;

  const columns = useMemo<DataTableProps<SubscriptionSummary>['columns']>(
    () => [
      {
        id: 'customer',
        header: t('customers.customer'),
        meta: { mobile: 'title' },
        cell: ({ row }) => (
          <span className="flex flex-col">
            <Link to={`/plans/customers/${row.original.id}`} className="font-medium text-text hover:underline" onClick={(e) => e.stopPropagation()}>
              {row.original.subject.name}
            </Link>
            {isPartner ? null : <span className="text-xs text-text-muted">{t(`subjects.${row.original.subject.type}`)}</span>}
          </span>
        ),
      },
      { id: 'plan', header: t('customers.plan'), meta: { mobile: 'subtitle' }, cell: ({ row }) => row.original.plan.name },
      { id: 'state', header: t('customers.state'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => <StateChip state={row.original.state} /> },
      {
        id: 'until',
        header: t('customers.until'),
        meta: { kind: 'date', mobile: 'detail' },
        cell: ({ row }) => {
          const until = row.original.currentPeriodEnd ?? row.original.trialEndsAt;
          return <span className="tabular-nums">{until ? formatDate(until) : '—'}</span>;
        },
      },
      { id: 'due', header: t('customers.due'), meta: { kind: 'money', mobile: 'detail' }, cell: ({ row }) => <span className="tabular-nums">{formatMoney(row.original.amountDue)}</span> },
    ],
    [t, isPartner],
  );

  return (
    <PlansFrame
      tab="customers"
      action={
        canAssign ? (
          <Button onClick={() => setGiving(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('customers.give')}
          </Button>
        ) : undefined
      }
    >
      <FilterBar
        search={{
          value: search,
          onChange: (v) => {
            setSearch(v);
            setPage(1);
          },
          placeholder: t('customers.search'),
        }}
      >
        <Select
          aria-label={t('customers.stateFilter')}
          value={state}
          onValueChange={(v) => {
            setState(v as SubscriptionState | typeof ANY);
            setPage(1);
          }}
          options={[{ value: ANY, label: t('customers.anyState') }, ...STATES.map((s) => ({ value: s, label: t(`states.${s}`) }))]}
        />
      </FilterBar>
      {query.isError ? (
        <LoadFailed query={query} />
      ) : (
        <>
          <DataTable<SubscriptionSummary>
            tableId="admin-subscriptions"
            columns={columns}
            data={query.data?.data ?? []}
            loading={query.isLoading}
            sort={null}
            onSortChange={() => undefined}
            getRowId={(s) => s.id}
            onRowClick={(s) => navigate(`/plans/customers/${s.id}`)}
            maxHeight="none"
            emptyState={
              filtered ? (
                <EmptyState variant="search" icon={SearchX} title={t('customers.noMatch')} />
              ) : (
                <EmptyState variant="inline" icon={Users} title={t('customers.empty')} description={t('customers.emptyHint')} />
              )
            }
          />
          {query.data && query.data.total > 0 ? (
            <Pagination page={page} pageSize={pageSize} total={query.data.total} totalPages={query.data.totalPages} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
          ) : null}
        </>
      )}
      {!giving ? null : isPartner ? <GivePlanToClientsDialog onClose={() => setGiving(false)} /> : <GivePlanDialog onClose={() => setGiving(false)} />}
    </PlansFrame>
  );
}

export function GivePlanDialog({ onClose }: { onClose: () => void }) {
  const { t } = useAppTranslation(['plans', 'common']);
  const text = usePlanText();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<PlanAudience>('partner');
  const [customer, setCustomer] = useState<string | null>(null);
  const [planId, setPlanId] = useState('');
  const [start, setStart] = useState<'trial' | 'bill_now'>('trial');
  const [search, setSearch] = useState('');
  const [tried, setTried] = useState(false);
  const q = useDeferredValue(search.trim());
  const customers = useQuery({ queryKey: [...BILLING_KEY, 'candidates', kind, q], queryFn: ({ signal }) => listPlanCandidates(kind, q, signal), placeholderData: (previous) => previous });
  const plans = useQuery({ queryKey: [...BILLING_KEY, 'plans'], queryFn: ({ signal }) => listPlans(signal) });
  const sellable = (plans.data ?? []).filter((p) => p.status === 'active' && p.audience === kind);
  const plan = sellable.find((p) => p.id === planId);
  const hasTrial = plan === undefined || plan.trialDays > 0;
  const startWith = hasTrial ? start : 'bill_now';

  const create = useMutation({
    mutationFn: () => createSubscription({ subjectType: kind, subjectId: customer!, planId, start: startWith }),
    onSuccess: (subscription) => {
      void queryClient.invalidateQueries({ queryKey: BILLING_KEY });
      toast({ tone: 'success', title: t('plans:customers.given') });
      navigate(`/plans/customers/${subscription.id}`);
    },
  });
  const missing = tried ? { error: t('plans:customers.required') } : {};

  return (
    <Dialog open onOpenChange={(open) => (open || create.isPending ? undefined : onClose())}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('plans:customers.giveTitle')}</DialogTitle>
          <DialogDescription>{t('plans:customers.giveHint')}</DialogDescription>
        </DialogHeader>
        {create.error ? <Alert tone="danger" title={translateApiError(create.error)} /> : null}
        {plans.isSuccess && sellable.length === 0 ? <Alert tone="warning" title={t('plans:customers.noPlans')} /> : null}
        <RadioCards
          aria-label={t('plans:customers.kind')}
          value={kind}
          onValueChange={(v) => {
            setKind(v as PlanAudience);
            setCustomer(null);
            setPlanId('');
          }}
          options={(['partner', 'company'] as const).map((k) => ({ value: k, label: t(`plans:subjects.${k}`) }))}
        />
        <FormField label={t('plans:customers.pick')} required {...(customer ? {} : missing)}>
          <Combobox
            key={kind}
            value={customer}
            onValueChange={setCustomer}
            onSearchChange={setSearch}
            loading={customers.isFetching}
            placeholder={t('plans:customers.pickPlaceholder')}
            options={(customers.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
          />
        </FormField>
        <FormField label={t('plans:customers.pickPlan')} required {...(planId ? {} : missing)}>
          <Select value={planId} onValueChange={setPlanId} disabled={sellable.length === 0} options={sellable.map((p) => ({ value: p.id, label: `${p.name}: ${text.price(p)}` }))} />
        </FormField>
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
          <Button variant="secondary" onClick={onClose} disabled={create.isPending}>
            {t('common:actions.cancel')}
          </Button>
          <Button
            loading={create.isPending}
            onClick={() => {
              setTried(true);
              if (customer && planId) create.mutate();
            }}
          >
            {t('plans:customers.give')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
