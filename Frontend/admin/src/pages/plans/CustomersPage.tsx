import { normalizeReferralCode, REFERRAL_CODE_PATTERN } from '@books/shared';
import type { PlanAudience, SubscriptionState, SubscriptionSummary } from '@books/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, SearchX, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { GivePlanToClientsDialog } from './GivePlanToClientsDialog.js';
import { LoadFailed, PlansFrame, useSeller } from './PlansFrame.js';
import { BILLING_KEY, StateChip, usePlanText } from '../../entities/billing/index.js';
import { createSubscription, listPlanCandidates, listPlans, listSubscriptions } from '../../shared/api/index.js';
import { useListControls } from '../../shared/hooks/useListControls.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useUrlFilter } from '../../shared/hooks/useUrlFilter.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, Button, DataTable, EmptyState, FormDialog, toast } from '../../shared/ui/index.js';
import type { DataTableProps } from '../../shared/ui/index.js';

const STATES: SubscriptionState[] = ['trialing', 'trial_ended', 'active', 'past_due', 'suspended', 'cancelled', 'ended'];

/** `/plans/customers`: who has which plan, and until when. */
export function CustomersPage() {
  const { t } = useAppTranslation('plans');
  const navigate = useNavigate();
  const isPartner = useSeller() === 'partner';
  const canAssign = usePermission('plans.edit');
  const list = useListControls(50);
  // In the address, because the home page links here with a filter already set.
  const [state, setState] = useUrlFilter<SubscriptionState>('state', STATES);
  const [giving, setGiving] = useState(false);
  const { page, pageSize, search = '' } = list.params;
  const params = { page, pageSize, search, ...(state ? { state } : {}) };
  const query = useQuery({ queryKey: [...BILLING_KEY, 'subscriptions', params], queryFn: ({ signal }) => listSubscriptions(params, signal), placeholderData: (previous) => previous });
  const filtered = search !== '' || state !== undefined;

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
          <DataTable<SubscriptionSummary>
            tableId="admin-subscriptions"
            columns={columns}
            {...list.table(query, t('customers.search'), <LoadFailed query={query} />)}
            filters={{
              fields: [{ type: 'select', name: 'state', label: t('customers.stateFilter'), placeholder: t('customers.anyState'), options: STATES.map((s) => ({ value: s, label: t(`states.${s}`) })) }],
              values: { state },
              onApply: (values) => {
                setState(STATES.find((s) => s === values.state));
                list.firstPage();
              },
            }}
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
      {!giving ? null : isPartner ? <GivePlanToClientsDialog onClose={() => setGiving(false)} /> : <GivePlanDialog onClose={() => setGiving(false)} />}
    </PlansFrame>
  );
}

export function GivePlanDialog({ onClose }: { onClose: () => void }) {
  const { t } = useAppTranslation('plans');
  const text = usePlanText();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const plans = useQuery({ queryKey: [...BILLING_KEY, 'plans'], queryFn: ({ signal }) => listPlans(signal) });
  const sellable = (plans.data ?? []).filter((p) => p.status === 'active');
  const hasTrial = (planId: string) => (sellable.find((p) => p.id === planId)?.trialDays ?? 1) > 0;

  return (
    <FormDialog
      onClose={onClose}
      title={t('customers.giveTitle')}
      description={t('customers.giveHint')}
      submitLabel={t('customers.give')}
      notice={plans.isSuccess && sellable.length === 0 ? <Alert tone="warning" title={t('customers.noPlans')} /> : null}
      initialValues={{ kind: 'partner' as PlanAudience, subjectId: '', planId: '', start: 'trial' as 'trial' | 'bill_now', codeText: '' }}
      // A plan with no trial can only be billed at once.
      derive={(patch) => (patch.planId && !hasTrial(patch.planId) ? { ...patch, start: 'bill_now' as const } : patch)}
      onSubmit={async (_, { values: { kind, codeText, ...rest } }) => {
        const code = normalizeReferralCode(codeText);
        const subscription = await createSubscription({ subjectType: kind, ...rest, ...(code === '' ? {} : { referralCode: code }) });
        void queryClient.invalidateQueries({ queryKey: BILLING_KEY });
        toast({ tone: 'success', title: t('customers.given') });
        navigate(`/plans/customers/${subscription.id}`);
      }}
      fields={[
        { name: 'kind', type: 'radioCards', label: t('customers.kind'), options: (['partner', 'company'] as const).map((k) => ({ value: k, label: t(`subjects.${k}`) })) },
        {
          name: 'subjectId',
          type: 'combobox',
          label: t('customers.pick'),
          placeholder: t('customers.pickPlaceholder'),
          required: t('customers.required'),
          dependsOn: ['kind'],
          searchOptions: async (search, { kind }, signal) => (await listPlanCandidates(kind, search, signal)).map((c) => ({ value: c.id, label: c.name })),
        },
        {
          name: 'planId',
          type: 'select',
          label: t('customers.pickPlan'),
          required: t('customers.required'),
          dependsOn: ['kind'],
          options: ({ kind }) => sellable.filter((p) => p.audience === kind).map((p) => ({ value: p.id, label: `${p.name}: ${text.price(p)}` })),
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
        {
          name: 'codeText',
          type: 'text',
          label: t('customers.code'),
          hint: t('customers.codeHint'),
          autoComplete: 'off',
          validation: {
            maxLength: 20,
            custom: (value) => {
              const code = normalizeReferralCode(String(value));
              return code === '' || REFERRAL_CODE_PATTERN.test(code) ? undefined : t('customers.codeError');
            },
          },
        },
      ]}
    />
  );
}
