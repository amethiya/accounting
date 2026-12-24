import { AGEING_BUCKETS, PROFIT_VIEW_KEYS } from '@books/shared';
import type { BillBucket, OutstandingBillRow, OutstandingSide } from '@books/shared';
import { ArrowDown, BellRing, CalendarClock, FileText, HandCoins, History, MoreHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

import { DocNumberCell } from './registerCells.js';
import { newBankingPath, recordPaymentTarget } from '../../entities/banking-document/index.js';
import { FollowUpDialog } from '../../features/manage-payment-follow-up/index.js';
import { ReminderHistoryDrawer, SendReminderDialog } from '../../features/send-payment-reminder/index.js';
import { useAllPermissions } from '../../shared/hooks/useAllPermissions.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { formatRelative } from '../../shared/lib/relativeTime.js';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  StatusChip,
  Tooltip,
  cn,
} from '../../shared/ui/index.js';
import type { StatusChipTone } from '../../shared/ui/index.js';
import type { RegisterColumn } from '../../widgets/register-table/index.js';

/** The ageing columns in order (T-1725 D3): the four buckets of `AGEING_BUCKETS`, with Not due in front on the due-date basis. */
export const BUCKET_KEYS = AGEING_BUCKETS.map((b) => b.key);

const BUCKET_TONE: Record<BillBucket, StatusChipTone> = {
  not_due: 'neutral',
  d0_30: 'info',
  d31_60: 'warning',
  d61_90: 'warning',
  d90_plus: 'danger',
};

/** The class of a days-overdue figure (T-1725 D4): danger token above 90 days, warning above 30; the number itself is always shown too. */
export function overdueTone(days: number): string {
  if (days > 90) return 'font-semibold text-danger';
  if (days > 30) return 'font-medium text-warning';
  return '';
}

/** A money cell that shows a negative open balance with a "Cr" (receivables) or "Dr" (payables) hint and says what it means (T-1710 D4). */
export function SignedMoney({ value, side }: { value: string; side: OutstandingSide }) {
  const { t } = useAppTranslation('reports');
  if (!value.startsWith('-')) return <span>{formatMoney(value)}</span>;
  const hint = side === 'receivable' ? t('outstanding.cr.receivableHint') : t('outstanding.cr.payableHint');
  return (
    <span className="inline-flex items-center justify-end gap-1.5">
      {formatMoney(value)}
      <Tooltip content={hint}>
        <span>
          <StatusChip tone="info" dot={false}>
            {side === 'receivable' ? t('outstanding.cr.receivable') : t('outstanding.cr.payable')}
          </StatusChip>
        </span>
      </Tooltip>
    </span>
  );
}

export function BucketChip({ bucket }: { bucket: BillBucket }) {
  const { t } = useAppTranslation('reports');
  return (
    <StatusChip tone={BUCKET_TONE[bucket]} dot={false}>
      {t(`ageing.buckets.${bucket}`)}
    </StatusChip>
  );
}

export interface SortHeaderProps {
  label: string;
  active: boolean;
  onSelect: () => void;
}

/** A column header the user clicks to sort by (server sort keys only, T-1725 D3). The active one shows an arrow. */
export function SortHeader({ label, active, onSelect }: SortHeaderProps) {
  const { t } = useAppTranslation('reports');
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      aria-label={t('outstanding.sortBy', { column: label })}
      className={cn(
        'inline-flex items-center gap-1 rounded-sm font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        active && 'underline underline-offset-4',
      )}
    >
      {label}
      <ArrowDown aria-hidden="true" className={cn('h-3 w-3', active ? 'opacity-100' : 'opacity-0')} />
    </button>
  );
}

interface MenuAction {
  key: string;
  label: string;
  onSelect: () => void;
  icon?: ReactNode;
}

/** The "row actions" kebab. With nothing permitted it renders nothing at all (fail closed). */
export function RowActionMenu({ actions }: { actions: readonly MenuAction[] }) {
  const { t } = useAppTranslation('reports');
  if (actions.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="sm" aria-label={t('outstanding.action.menu')}>
          <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.map((a) => (
          <DropdownMenuItem key={a.key} onSelect={a.onSelect}>
            {a.icon}
            {a.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const ICON = <HandCoins aria-hidden="true" className="h-4 w-4" />;

/** What the payment-tracking actions of a row need to know: the party only (the company comes from the session). */
interface TrackingParty {
  id: string;
  name: string;
}

type TrackingDialog = 'send' | 'history' | 'followUp' | null;

/**
 * The reminder and follow-up actions of one party (T-1727), each shown only when every key the server needs is held: send needs
 * sales.share + reports.view + sales.view (customers only); history reads with reports.view + sales.view; a follow-up writes
 * with sales.edit (receivable) or purchase.edit (payable) plus reports.view and the side's view key. Unknown keys hide (fail closed).
 */
function useTrackingActions(side: OutstandingSide, party: TrackingParty) {
  const { t } = useAppTranslation('reports');
  const [dialog, setDialog] = useState<TrackingDialog>(null);
  const receivable = side === 'receivable';
  const canSend = useAllPermissions(['sales.share', 'reports.view', 'sales.view']);
  const canRead = useAllPermissions(['reports.view', 'sales.view']);
  const canFollowUp = useAllPermissions(receivable ? ['sales.edit', 'reports.view', 'sales.view'] : ['purchase.edit', 'reports.view', 'purchase.view']);
  const actions: MenuAction[] = [];
  if (receivable && canSend) {
    actions.push({ key: 'remind', label: t('reminders.action.send'), icon: <BellRing aria-hidden="true" className="h-4 w-4" />, onSelect: () => setDialog('send') });
  }
  if (receivable && canRead) {
    actions.push({ key: 'history', label: t('reminders.action.history'), icon: <History aria-hidden="true" className="h-4 w-4" />, onSelect: () => setDialog('history') });
  }
  if (canFollowUp) {
    actions.push({ key: 'followUp', label: t('followUps.action.add'), icon: <CalendarClock aria-hidden="true" className="h-4 w-4" />, onSelect: () => setDialog('followUp') });
  }
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };
  const dialogs = (
    <>
      {dialog === 'send' ? <SendReminderDialog party={party} open onOpenChange={close} /> : null}
      {dialog === 'history' ? <ReminderHistoryDrawer party={party} open onOpenChange={close} /> : null}
      {dialog === 'followUp' ? <FollowUpDialog side={side} party={party} open onOpenChange={close} /> : null}
    </>
  );
  return { actions, dialogs };
}

/** The "Last reminded ..." text and the earliest open follow-up date under a party name (T-1727 D2, D3; T-1712 D10). */
export function PartyTrackingMeta({ lastReminderAt, openFollowUp }: { lastReminderAt?: string | null | undefined; openFollowUp?: { id: string; dueOn: string } | null | undefined }) {
  const { t, i18n } = useAppTranslation('reports');
  if (!lastReminderAt && !openFollowUp) return null;
  const overdue = openFollowUp ? openFollowUp.dueOn < todayIso() : false;
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-muted">
      {lastReminderAt ? <span>{t('reminders.lastReminded', { when: formatRelative(lastReminderAt, i18n.language) })}</span> : null}
      {openFollowUp ? (
        <StatusChip tone={overdue ? 'danger' : 'info'} dot={false}>
          {t('followUps.chip', { date: formatDate(openFollowUp.dueOn) })}
        </StatusChip>
      ) : null}
    </span>
  );
}

/** Row actions of a party row: View bills, statement, record money, send reminder, reminders, add follow-up (T-1725 D3, T-1727). */
export function PartyRowActions({
  partyId,
  partyName,
  side,
  onViewBills,
}: {
  partyId: string;
  partyName: string;
  side: OutstandingSide;
  onViewBills: (partyId: string) => void;
}) {
  const { t } = useAppTranslation('reports');
  const navigate = useNavigate();
  const canRecord = usePermission('banking.create');
  const canStatement = useAllPermissions(PROFIT_VIEW_KEYS);
  const tracking = useTrackingActions(side, { id: partyId, name: partyName });
  const actions: MenuAction[] = [{ key: 'bills', label: t('outstanding.action.viewBills'), onSelect: () => onViewBills(partyId) }];
  if (canStatement) {
    actions.push({
      key: 'statement',
      label: t('partyStatement.link'),
      icon: <FileText aria-hidden="true" className="h-4 w-4" />,
      onSelect: () => void navigate(`/reports/party-statement?${new URLSearchParams({ partyId }).toString()}`),
    });
  }
  if (canRecord) {
    const kind = side === 'receivable' ? 'receipts' : 'payments';
    actions.push({
      key: 'record',
      label: side === 'receivable' ? t('outstanding.action.recordReceipt') : t('outstanding.action.recordPayment'),
      icon: ICON,
      onSelect: () => void navigate(`${newBankingPath(kind)}?${new URLSearchParams({ partyId }).toString()}`),
    });
  }
  actions.push(...tracking.actions);
  return (
    <>
      <RowActionMenu actions={actions} />
      {tracking.dialogs}
    </>
  );
}

/** Row action of a bill row: record receipt, payment or refund with the bill preallocated (T-1612 D3), and the party's reminder and follow-up. */
export function BillRowActions({ row }: { row: OutstandingBillRow }) {
  const { t } = useAppTranslation('reports');
  const navigate = useNavigate();
  const canRecord = usePermission('banking.create');
  const side: OutstandingSide = row.targetType === 'sales_invoice' ? 'receivable' : 'payable';
  const tracking = useTrackingActions(side, { id: row.partyId, name: row.partyName });
  const actions: MenuAction[] = [];
  if (canRecord) {
    const { path, refund } = recordPaymentTarget(row.targetType, row.partyId, row.targetId, row.balance);
    const label = refund
      ? t('outstanding.action.recordRefund')
      : row.targetType === 'sales_invoice'
        ? t('outstanding.action.recordReceipt')
        : t('outstanding.action.recordPayment');
    actions.push({ key: 'record', label, icon: ICON, onSelect: () => void navigate(path) });
  }
  actions.push(...tracking.actions);
  return (
    <>
      <RowActionMenu actions={actions} />
      {tracking.dialogs}
    </>
  );
}

export const DOC_LINK: Record<OutstandingBillRow['targetType'], { base: string; permission: string }> = {
  sales_invoice: { base: '/sales/invoices', permission: 'sales.view' },
  purchase_bill: { base: '/purchase/bills', permission: 'purchase.view' },
  expense: { base: '/expenses', permission: 'expenses.view' },
};

export interface BillSort {
  /** The server sort key now in force. */
  active: string;
  onSelect: (key: string) => void;
}

/**
 * The bill table of D4, shared by the bill view and the due-date list (D5). `sort` keys follow `BILL_OUTSTANDING_SORTS`;
 * omit it for the due-date list, which has no sorting.
 */
export function useBillColumns(side: OutstandingSide, sort?: BillSort): RegisterColumn<OutstandingBillRow>[] {
  const { t } = useAppTranslation('reports');
  const active = sort?.active;
  const onSelect = sort?.onSelect;
  return useMemo(() => {
    const sortable = (key: string, label: string): Pick<RegisterColumn<OutstandingBillRow>, 'renderHeader'> =>
      onSelect ? { renderHeader: () => <SortHeader label={label} active={active === key} onSelect={() => onSelect(key)} /> } : {};
    return [
      {
        key: 'number',
        header: t('outstanding.col.number'),
        render: (row) => {
          const link = DOC_LINK[row.data.targetType];
          return <DocNumberCell to={`${link.base}/${row.data.targetId}`} permission={link.permission} number={row.data.number} />;
        },
      },
      { key: 'date', header: t('outstanding.col.date'), kind: 'date', ...sortable('date', t('outstanding.col.date')) },
      { key: 'dueDate', header: t('outstanding.col.dueDate'), kind: 'date', ...sortable('due_date', t('outstanding.col.dueDate')) },
      { key: 'partyName', header: t('outstanding.col.party'), ...sortable('party', t('outstanding.col.party')) },
      { key: 'partyAmount', header: t('outstanding.col.amount'), kind: 'money' },
      { key: 'adjustments', header: t('outstanding.col.adjustments'), kind: 'money', optional: true },
      { key: 'settled', header: side === 'receivable' ? t('outstanding.col.received') : t('outstanding.col.paid'), kind: 'money' },
      {
        key: 'balance',
        header: t('outstanding.col.balance'),
        kind: 'money',
        ...sortable('balance', t('outstanding.col.balance')),
        render: (row) => <SignedMoney value={row.data.balance} side={side} />,
      },
      {
        key: 'overdueDays',
        header: t('outstanding.col.daysOverdue'),
        kind: 'count',
        render: (row) =>
          row.data.overdueDays > 0 ? (
            <span className={cn('tabular-nums', overdueTone(row.data.overdueDays))}>{row.data.overdueDays}</span>
          ) : (
            <span className="text-text-muted">-</span>
          ),
      },
      { key: 'bucket', header: t('outstanding.col.bucket'), align: 'left', render: (row) => <BucketChip bucket={row.data.bucket} /> },
      { key: 'actions', header: t('outstanding.col.actions'), align: 'right', render: (row) => <BillRowActions row={row.data} /> },
    ];
  }, [t, side, active, onSelect]);
}
