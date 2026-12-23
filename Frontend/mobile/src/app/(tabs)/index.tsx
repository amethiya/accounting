import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { businessAlerts, businessSummary, firmQueueSummary, listWaitingForMe } from '../../shared/api/endpoints';
import { useT } from '../../shared/i18n';
import { useSession } from '../../shared/session/store';
import { useAccess, useWorkspaceKey } from '../../shared/session/useAccess';
import { Button, Card, Chip, Failed, Loading, Notice, Screen, Txt } from '../../shared/ui';
import { compareMoney, formatMoney, formatMoneyCompact } from '../../shared/webShared';

function Waiting({ count, late }: { count: number; late: number }) {
  const { t } = useT();
  const router = useRouter();
  return (
    <Card>
      <Txt as="heading">{count > 0 ? t('home.waiting', { count }) : t('home.waitingNone')}</Txt>
      {late > 0 ? <Chip tone="warning" label={t('home.late', { count: late })} /> : null}
      {count > 0 ? <Button label={t('home.review')} onPress={() => router.navigate('/(tabs)/approvals')} /> : null}
    </Card>
  );
}

function Figure({ label, amount, note, noteTone }: { label: string; amount: string; note?: string; noteTone?: 'warning' | 'danger' | 'neutral' }) {
  const { language } = useT();
  return (
    <Card style={{ flexBasis: '47%', flexGrow: 1 }}>
      <Txt as="small" color="textMuted">{label}</Txt>
      <View accessible accessibilityLabel={formatMoney(amount)}>
        <Txt as="figure">{formatMoneyCompact(amount, language)}</Txt>
      </View>
      {note ? <Chip label={note} tone={noteTone ?? 'neutral'} /> : null}
    </Card>
  );
}

const isOver = (amount: string) => compareMoney(amount, '0') > 0;

function CompanyHome() {
  const { t, language } = useT();
  const key = useWorkspaceKey();
  const access = useAccess();
  const summary = useQuery({ queryKey: [...key, 'summary'], queryFn: ({ signal }) => businessSummary(signal) });
  const alerts = useQuery({ queryKey: [...key, 'alerts'], queryFn: ({ signal }) => businessAlerts(signal) });
  const waiting = useQuery({ queryKey: [...key, 'review', 'waiting-count'], queryFn: ({ signal }) => listWaitingForMe(1, signal), enabled: access.canApprove });
  const overdue = (amount: string) => (isOver(amount) ? t('home.overdue', { amount: formatMoneyCompact(amount, language) }) : t('home.noOverdue'));

  const refresh = () => void Promise.all([summary.refetch(), alerts.refetch(), ...(access.canApprove ? [waiting.refetch()] : [])]);
  const name = useSession((s) => s.user?.fullName ?? '');
  const workspace = useSession((s) => s.workspace?.name ?? '');
  const d = summary.data;
  const overdrawn = d?.cashBank && d.cashBank.total.side === 'cr' && isOver(d.cashBank.total.amount) ? ({ note: t('home.overdrawn'), noteTone: 'danger' } as const) : {};
  const due = alerts.data?.dueThisWeek?.payable;
  return (
    <Screen inTabs title={t('home.hello', { name })} subtitle={workspace} onRefresh={refresh} refreshing={summary.isRefetching}>
      {waiting.data ? <Waiting count={waiting.data.total} late={0} /> : null}
      {summary.isPending ? (
        <Loading />
      ) : summary.isError ? (
        <Failed error={summary.error} onRetry={refresh} />
      ) : d ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {d.receivables ? <Figure label={t('home.toCollect')} amount={d.receivables.openTotal} note={overdue(d.receivables.overdue)} noteTone={isOver(d.receivables.overdue) ? 'warning' : 'neutral'} /> : null}
          {d.payables ? <Figure label={t('home.toPay')} amount={d.payables.openTotal} note={overdue(d.payables.overdue)} noteTone={isOver(d.payables.overdue) ? 'warning' : 'neutral'} /> : null}
          {d.cashBank ? <Figure label={t('home.cashBank')} amount={d.cashBank.total.amount} {...overdrawn} /> : null}
          {d.sales ? <Figure label={t('home.sales')} amount={d.sales.net} /> : null}
          {due && due.count > 0 ? <Figure label={t('home.dueThisWeek')} amount={due.amount} note={t('home.billCount', { count: due.count })} /> : null}
        </View>
      ) : null}
    </Screen>
  );
}

function FirmHome() {
  const { t } = useT();
  const router = useRouter();
  const key = useWorkspaceKey();
  const name = useSession((s) => s.user?.fullName ?? '');
  const workspace = useSession((s) => s.workspace?.name ?? '');
  const queue = useQuery({ queryKey: [...key, 'review', 'summary'], queryFn: ({ signal }) => firmQueueSummary(signal) });
  return (
    <Screen inTabs title={t('home.hello', { name })} subtitle={workspace} onRefresh={() => void queue.refetch()} refreshing={queue.isRefetching}>
      {queue.isPending ? (
        <Loading />
      ) : queue.isError ? (
        <Failed error={queue.error} onRetry={() => void queue.refetch()} />
      ) : (
        <Waiting count={queue.data.submitted.count} late={queue.data.submitted.overSla} />
      )}
      <Notice tone="info">{t('workspace.pickCompany')}</Notice>
      <Button kind="secondary" label={t('workspace.choose')} onPress={() => router.push('/workspace')} />
    </Screen>
  );
}

export default function Home() {
  const kind = useSession((s) => s.workspace?.kind);
  return kind === 'firm' ? <FirmHome /> : <CompanyHome />;
}
