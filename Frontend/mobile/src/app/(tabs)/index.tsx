import { hasPortalLook, isMonthItemDone } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { View } from 'react-native';

import { Bell } from '../../features/alerts/Bell';
import { PhoneAlerts } from '../../features/alerts/PhoneAlerts';
import { periodText } from '../../features/alerts/sentence';
import { PlatformHome } from '../../features/platform/PlatformHome';
import { businessAlerts, businessSummary, firmQueueSummary, listCustomerPapers, listPapers, listSignOffs, listWaitingForMe, paperMonths, taskSummary } from '../../shared/api/endpoints';
import { useT } from '../../shared/i18n';
import { compareMoney, formatMoneyCompact } from '../../shared/lib/money';
import { useSession } from '../../shared/session/store';
import { mayBill, maySeeOwed } from '../../shared/session/tabs';
import { useAccess, useWorkspaceKey } from '../../shared/session/useAccess';
import { useReload } from '../../shared/session/useReload';
import { Button, Card, Chip, Failed, Figure, Loading, NoticeIcon, PlusIcon, RupeeIcon, Screen, SendIcon, Shortcuts, TasksIcon, Txt } from '../../shared/ui';
import type { Shortcut } from '../../shared/ui';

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

/** One thing to know, and where to act on it. */
function Task({ text, chip, action, to }: { text: string; chip?: string | null; action: string; to: Href | null }) {
  const router = useRouter();
  return (
    <Card>
      <Txt as="heading">{text}</Txt>
      {chip ? <Chip tone="warning" label={chip} /> : null}
      {to ? <Button label={action} onPress={() => router.navigate(to)} /> : null}
    </Card>
  );
}

/** What the accountant is waiting for from this business: figures to approve, and papers. */
function ForAccountant() {
  const { t, language } = useT();
  const key = useWorkspaceKey();
  const { can } = useAccess();
  const mayAnswer = can('portal.edit');
  const maySend = can('portal.create');
  const signOffs = useQuery({ queryKey: [...key, 'signOffs', 'waiting'], queryFn: ({ signal }) => listSignOffs('waiting', signal), enabled: mayAnswer });
  const months = useQuery({ queryKey: [...key, 'paperMonths'], queryFn: ({ signal }) => paperMonths(signal), enabled: maySend });
  const again = useQuery({ queryKey: [...key, 'papers', 'againCount'], queryFn: ({ signal }) => listPapers({ status: 'resend', page: 1 }, signal), enabled: maySend });
  const waiting = signOffs.data?.total ?? 0;
  const month = months.data?.on ? months.data.months.filter((m) => m.state !== 'complete').at(-1) : undefined;
  const kinds = month?.items.filter((i) => !isMonthItemDone(i)).map((i) => t(`papers.kind.${i.kind}`)) ?? [];
  return (
    <>
      {waiting > 0 ? <Task text={t('signOffs.waiting', { count: waiting })} action={t('signOffs.open')} to="/sign-offs" /> : null}
      {again.data && again.data.total > 0 ? <Task text={t('home.sendAgain', { count: again.data.total })} action={t('home.openPapers')} to="/(tabs)/papers" /> : null}
      {month ? (
        <Task text={`${t('papers.missing')}: ${periodText(month.period, language)}`} chip={kinds.join(', ')} action={t('home.openPapers')} to="/(tabs)/papers" />
      ) : months.data?.accountant ? (
        <Task text={months.data.on ? t('papers.allIn') : t('home.sendTo', { accountant: months.data.accountant })} action={t('papers.send')} to="/send" />
      ) : null}
    </>
  );
}

const isOver = (amount: string) => compareMoney(amount, '0') > 0;

function CompanyHome() {
  const { t, language } = useT();
  const key = useWorkspaceKey();
  const access = useAccess();
  const router = useRouter();
  const reload = useReload();
  const simple = hasPortalLook(access.can);
  // The accountant looking into these books is the one who receives the papers.
  const isAccountant = access.can('portal.approve');
  const mayScan = !simple && access.can('expenses.create') && access.can('expenses.view');
  const mayRead = !simple && access.can('reports.view');
  const summary = useQuery({ queryKey: [...key, 'summary'], queryFn: ({ signal }) => businessSummary(signal) });
  const alerts = useQuery({ queryKey: [...key, 'alerts'], queryFn: ({ signal }) => businessAlerts(signal) });
  const waiting = useQuery({ queryKey: [...key, 'review', 'waiting-count'], queryFn: ({ signal }) => listWaitingForMe(1, signal), enabled: access.canApprove && !simple });
  const overdue = (amount: string) => (isOver(amount) ? t('home.overdue', { amount: formatMoneyCompact(amount, language) }) : t('home.noOverdue'));

  const name = useSession((s) => s.user?.fullName ?? '');
  const workspace = useSession((s) => s.workspace?.name ?? '');
  const d = summary.data;
  const overdrawn = d?.cashBank && d.cashBank.total.side === 'cr' && isOver(d.cashBank.total.amount) ? ({ note: t('home.overdrawn'), noteTone: 'danger' } as const) : {};
  const due = alerts.data?.dueThisWeek?.payable;
  const more: Shortcut[] = [
    ...(mayBill(access.can) ? [{ label: t('newBill.title'), icon: PlusIcon, onPress: () => router.push('/new-bill') }] : []),
    ...(maySeeOwed(access.can) ? [{ label: t('owed.title'), icon: RupeeIcon, onPress: () => router.push('/owed') }] : []),
    ...(!simple && access.can('gst.view') ? [{ label: t('notices.title'), icon: NoticeIcon, onPress: () => router.push('/notices') }] : []),
  ];
  return (
    <Screen inTabs title={t('home.hello', { name })} subtitle={workspace} action={<Bell />} {...reload}>
      <PhoneAlerts onlyOffer />
      {isAccountant ? null : <ForAccountant />}
      {waiting.data ? <Waiting count={waiting.data.total} late={0} /> : null}
      {summary.isPending ? (
        <Loading />
      ) : summary.isError ? (
        <Failed error={summary.error} onRetry={reload.onRefresh} />
      ) : d ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {d.receivables ? <Figure label={t('home.toCollect')} amount={d.receivables.openTotal} note={overdue(d.receivables.overdue)} noteTone={isOver(d.receivables.overdue) ? 'warning' : 'neutral'} /> : null}
          {d.payables ? <Figure label={t('home.toPay')} amount={d.payables.openTotal} note={overdue(d.payables.overdue)} noteTone={isOver(d.payables.overdue) ? 'warning' : 'neutral'} /> : null}
          {d.cashBank ? <Figure label={t('home.cashBank')} amount={d.cashBank.total.amount} {...overdrawn} /> : null}
          {d.sales ? <Figure label={t('home.sales')} amount={d.sales.net} /> : null}
          {due && due.count > 0 ? <Figure label={t('home.dueThisWeek')} amount={due.amount} note={t('home.billCount', { count: due.count })} /> : null}
        </View>
      ) : null}
      <Shortcuts items={more} />
      {mayRead ? <Button kind="secondary" label={t('reports.title')} onPress={() => router.navigate('/(tabs)/reports')} /> : null}
      {mayScan ? <Button kind="secondary" label={t('home.scan')} onPress={() => router.push('/capture')} /> : null}
    </Screen>
  );
}

function FirmHome() {
  const { t } = useT();
  const reload = useReload();
  const router = useRouter();
  const key = useWorkspaceKey();
  const name = useSession((s) => s.user?.fullName ?? '');
  const workspace = useSession((s) => s.workspace?.name ?? '');
  const { can } = useAccess();
  const seesPapers = can('portal.view');
  const seesTasks = can('tasks.view');
  const papers = useQuery({ queryKey: [...key, 'papers', 'newCount'], queryFn: ({ signal }) => listCustomerPapers({ status: 'new', search: '', page: 1 }, signal), enabled: seesPapers });
  const tasks = useQuery({ queryKey: [...key, 'tasks', 'summary'], queryFn: ({ signal }) => taskSummary(signal), enabled: seesTasks });
  const queue = useQuery({ queryKey: [...key, 'review', 'summary'], queryFn: ({ signal }) => firmQueueSummary(signal) });
  const newPapers = papers.data?.counts.new ?? 0;
  const more: Shortcut[] = [
    ...(can('company.view') ? [{ label: t('gst.title'), icon: TasksIcon, onPress: () => router.push('/gst-status') }] : []),
    ...(can('portal.approve') ? [{ label: t('nudge.title'), icon: SendIcon, onPress: () => router.push('/nudge') }] : []),
    ...(can('gst.view') ? [{ label: t('notices.title'), icon: NoticeIcon, onPress: () => router.push('/notices') }] : []),
  ];
  return (
    <Screen inTabs title={t('home.hello', { name })} subtitle={workspace} action={<Bell />} {...reload}>
      <PhoneAlerts onlyOffer />
      {queue.isPending ? (
        <Loading />
      ) : queue.isError ? (
        <Failed error={queue.error} onRetry={() => void queue.refetch()} />
      ) : (
        <Waiting count={queue.data.submitted.count} late={queue.data.submitted.overSla} />
      )}
      {papers.data ? <Task text={newPapers > 0 ? t('home.newPapers', { count: newPapers }) : t('home.noPapers')} action={t('home.openPapers')} to={newPapers > 0 ? '/(tabs)/papers' : null} /> : null}
      {tasks.data ? (
        <Task
          text={tasks.data.mine > 0 ? t('home.tasksMine', { count: tasks.data.mine }) : t('home.tasksNone')}
          chip={tasks.data.overdue > 0 ? t('home.tasksLate', { count: tasks.data.overdue }) : null}
          action={t('home.openTasks')}
          to="/(tabs)/tasks"
        />
      ) : null}
      <Shortcuts items={more} />
      <Button kind="secondary" label={t('home.customerReports')} onPress={() => router.push('/customers')} />
      <Button kind="secondary" label={t('workspace.choose')} onPress={() => router.push('/workspace')} />
    </Screen>
  );
}

export default function Home() {
  const kind = useSession((s) => s.workspace?.kind);
  if (kind === 'platform') return <PlatformHome />;
  return kind === 'firm' ? <FirmHome /> : <CompanyHome />;
}
