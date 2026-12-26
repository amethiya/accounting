import type { AdminAttentionKind, AdminHome } from '@books/shared';
import { periodLabel } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { View } from 'react-native';

import { adminHome } from '../../shared/api/endpoints';
import { platformText, useT } from '../../shared/i18n';
import { formatMoney } from '../../shared/lib/money';
import { useSession } from '../../shared/session/store';
import { useAccess, useWorkspaceKey } from '../../shared/session/useAccess';
import { useReload } from '../../shared/session/useReload';
import { Card, Failed, Figure, ListRow, Loading, Notice, PhoneIcon, ReportsIcon, Screen, Shortcuts, Trend, Txt } from '../../shared/ui';
import type { Shortcut } from '../../shared/ui';
import { Bell } from '../alerts/Bell';

/** Where each thing is dealt with. Null: only on the website. */
const PLACE: Record<AdminAttentionKind, Href | null> = {
  bills_overdue: { pathname: '/(tabs)/plans', params: { show: 'bills', status: 'overdue' } },
  trials_ending: { pathname: '/(tabs)/plans', params: { show: 'customers', state: 'trialing' } },
  trials_ended: { pathname: '/(tabs)/plans', params: { show: 'customers', state: 'trial_ended' } },
  firms_not_started: { pathname: '/(tabs)/firms', params: { health: 'not_started' } },
  firms_quiet: { pathname: '/(tabs)/firms', params: { health: 'quiet' } },
  users_locked: { pathname: '/(tabs)/users', params: { state: 'locked' } },
  website_requests: '/enquiries',
  invitations_expired: null,
  support_waiting: null,
};

/** The highest one is 1, the others their share of it. For drawing only, never for a sum. */
const shares = (amounts: readonly string[]): number[] => {
  const values = amounts.map(Number);
  const most = Math.max(...values, 0);
  return values.map((v) => (most > 0 ? Math.max(0, v) / most : 0));
};

function Income({ money }: { money: NonNullable<AdminHome['money']> }) {
  const { t, language } = useT();
  const parts = shares(money.receivedByMonth.map((m) => m.amount));
  const months = money.receivedByMonth;
  const name = (month: string | undefined) => (month ? periodLabel(month, language) : '');
  return (
    <>
      <Txt as="heading">{t('platform.income')}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <Figure label={t('platform.monthly')} amount={money.monthlyRevenue} note={t('platform.paying', { count: money.payingCustomers })} />
        <Figure label={t('platform.received')} amount={money.collectedThisMonth} />
        <Figure label={t('platform.overdue')} amount={money.overdueAmount} note={t('home.billCount', { count: money.overdueBills })} noteTone={money.overdueBills > 0 ? 'warning' : 'neutral'} />
      </View>
      {parts.some((p) => p > 0) ? (
        <Card>
          <Txt as="small" style={{ fontWeight: '600' }}>{t('platform.byMonth')}</Txt>
          <Trend
            label={months.map((m) => `${name(m.month)}: ${formatMoney(m.amount)}`).join(', ')}
            points={months.map((m, i) => ({ key: m.month, part: parts[i] ?? 0 }))}
            from={name(months[0]?.month)}
            to={name(months.at(-1)?.month)}
          />
        </Card>
      ) : null}
    </>
  );
}

export function PlatformHome() {
  const { t } = useT();
  const router = useRouter();
  const reload = useReload();
  const key = useWorkspaceKey();
  const { can } = useAccess();
  const name = useSession((s) => s.user?.fullName ?? '');
  const home = useQuery({ queryKey: [...key, 'home'], queryFn: ({ signal }) => adminHome(signal) });
  const more: Shortcut[] = [
    ...(can('tasks.view') ? [{ label: t('platform.enquiries'), icon: PhoneIcon, onPress: () => router.push('/enquiries') }] : []),
    ...(can('audit.view') ? [{ label: t('platform.usage'), icon: ReportsIcon, onPress: () => router.push('/usage') }] : []),
  ];
  return (
    <Screen inTabs title={t('home.hello', { name })} subtitle={t('workspace.platform')} action={<Bell />} {...reload}>
      {home.isPending ? (
        <Loading />
      ) : home.isError ? (
        <Failed error={home.error} onRetry={() => void home.refetch()} />
      ) : (
        <>
          <Txt as="heading">{t('platform.attention')}</Txt>
          {home.data.attention.length === 0 ? <Notice tone="success">{t('platform.nothing')}</Notice> : null}
          {home.data.attention.map(({ kind, count }) => {
            const to = PLACE[kind];
            return <ListRow key={kind} title={platformText(`attention.${kind}`, { count })} {...(to ? { onPress: () => router.navigate(to) } : { caption: t('platform.onWebsite') })} />;
          })}
          {home.data.money ? <Income money={home.data.money} /> : null}
        </>
      )}
      <Shortcuts items={more} />
    </Screen>
  );
}
