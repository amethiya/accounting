import { subscriptionState } from '@books/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { BillRow } from '../../features/platform/BillSheet';
import { planTone } from '../../features/platform/tones';
import { planBills, planCustomers } from '../../shared/api/endpoints';
import { platformText, useT } from '../../shared/i18n';
import { formatDate } from '../../shared/lib/dates';
import { compareMoney, formatMoney } from '../../shared/lib/money';
import { useDebounced } from '../../shared/lib/useDebounced';
import { usePages } from '../../shared/lib/usePages';
import { useWorkspaceKey } from '../../shared/session/useAccess';
import { useReload } from '../../shared/session/useReload';
import { Chip, Choices, Field, ListRow, Notice, Screen, Segments } from '../../shared/ui';
import { Pages } from '../../shared/ui/Pages';

const BILLS = ['overdue', 'open', 'paid', 'void'] as const;

function Bills({ status, term }: { status: (typeof BILLS)[number] | undefined; term: string }) {
  const { t } = useT();
  const key = useWorkspaceKey();
  const [done, setDone] = useState<string | null>(null);
  const pages = usePages([...key, 'plans', 'bills', term, status], (page, signal) => planBills({ search: term, page, ...(status ? { status } : {}) }, signal));
  return (
    <>
      {done ? <Notice tone="success">{done}</Notice> : null}
      <Pages pages={pages} empty={t('platform.noMatch')}>{(b) => <BillRow key={b.id} bill={b} onPaid={setDone} />}</Pages>
    </>
  );
}

function Customers({ state, term }: { state: string | undefined; term: string }) {
  const { t } = useT();
  const router = useRouter();
  const key = useWorkspaceKey();
  const pages = usePages([...key, 'plans', 'customers', term, state], (page, signal) => planCustomers({ search: term, page, ...(state ? { state } : {}) }, signal));
  return (
    <Pages pages={pages} empty={t('platform.noMatch')}>
      {(s) => {
        const until = s.state === 'trialing' || s.state === 'trial_ended' ? s.trialEndsAt : s.currentPeriodEnd;
        return (
          <ListRow
            key={s.id}
            title={s.subject.name}
            caption={[s.plan.name, until ? t('platform.until', { date: formatDate(until) }) : null].filter(Boolean).join(' · ')}
            chips={
              <>
                <Chip tone={planTone[s.state]} label={platformText(`state.${s.state}`)} />
                {compareMoney(s.amountDue, '0') > 0 ? <Chip tone="warning" label={t('platform.toPay', { amount: formatMoney(s.amountDue) })} /> : null}
              </>
            }
            onPress={() => router.push({ pathname: '/plan/[id]', params: { id: s.id } })}
          />
        );
      }}
    </Pages>
  );
}

export default function Plans() {
  const { t } = useT();
  const router = useRouter();
  const reload = useReload('plans');
  const params = useLocalSearchParams<{ show?: string; status?: string; state?: string }>();
  const show = params.show === 'customers' ? 'customers' : 'bills';
  const status = BILLS.find((s) => s === params.status);
  const state = subscriptionState.safeParse(params.state).data;
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim());
  const all = { key: 'all', label: t('platform.all') };
  return (
    <Screen inTabs title={t('platform.plansTitle')} {...reload}>
      <Segments value={show} onChange={(next) => router.setParams({ show: next })} options={[{ key: 'bills', label: t('platform.bills') }, { key: 'customers', label: t('platform.customers') }]} />
      <Field label={t(show === 'bills' ? 'platform.searchBills' : 'platform.searchCustomers')} value={search} onChangeText={setSearch} autoCorrect={false} />
      {show === 'bills' ? (
        <Choices label={t('platform.show')} value={status ?? 'all'} onChange={(next) => router.setParams({ status: next })} options={[all, ...BILLS.map((s) => ({ key: s, label: platformText(`bill.${s}`) }))]} />
      ) : (
        <Choices label={t('platform.show')} value={state ?? 'all'} onChange={(next) => router.setParams({ state: next })} options={[all, ...subscriptionState.options.map((s) => ({ key: s, label: platformText(`state.${s}`) }))]} />
      )}
      {show === 'bills' ? <Bills status={status} term={term} /> : <Customers state={state} term={term} />}
    </Screen>
  );
}
