import type { FollowUpStatus, FollowUpView, OutstandingSide } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { CalendarCheck } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { useFollowUps, useInvalidatePaymentTracking } from '../../entities/payment-tracking/index.js';
import { FollowUpDialog } from '../../features/manage-payment-follow-up/index.js';
import { ApiError } from '../../shared/api/client.js';
import { closeFollowUp } from '../../shared/api/paymentTracking.js';
import { useAllPermissions } from '../../shared/hooks/useAllPermissions.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { addDaysIso, formatDate, todayIso } from '../../shared/lib/dates.js';
import {
  Alert,
  Button,
  ConfirmDialog,
  EmptyState,
  Pagination,
  SegmentedControl,
  Skeleton,
  StatusChip,
  cn,
  toast,
} from '../../shared/ui/index.js';

const STATUSES = ['open', 'done', 'cancelled'] as const satisfies readonly FollowUpStatus[];
const DUES = ['all', 'overdue', 'today', 'week'] as const;
type Due = (typeof DUES)[number];
type Owner = 'mine' | 'all';

const STATUS_TONE = { open: 'info', done: 'success', cancelled: 'neutral' } as const;

/** Whether the caller may write follow-ups of a side (server keys, UI convenience only). */
function useCanWrite(side: OutstandingSide): boolean {
  const receivable = useAllPermissions(['sales.edit', 'reports.view', 'sales.view']);
  const payable = useAllPermissions(['purchase.edit', 'reports.view', 'purchase.view']);
  return side === 'receivable' ? receivable : payable;
}

function FollowUpRow({ row, onEdit, onClose }: { row: FollowUpView; onEdit: (row: FollowUpView) => void; onClose: (row: FollowUpView, outcome: 'done' | 'cancelled') => void }) {
  const { t } = useAppTranslation('reports');
  const { t: te } = useAppTranslation('enums');
  const canWrite = useCanWrite(row.side);
  const open = row.status === 'open';
  const partyLink = row.side === 'receivable' ? '/outstanding/receivables' : '/outstanding/payables';
  return (
    <tr className="align-top">
      <td className="px-3 py-3">
        <Link
          to={`${partyLink}?${new URLSearchParams({ view: 'bill', partyId: row.partyId }).toString()}`}
          className="font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {row.partyName}
        </Link>
      </td>
      <td className="px-3 py-3 text-sm">{t(`followUps.side.${row.side}`)}</td>
      <td className="whitespace-nowrap px-3 py-3 text-sm tabular-nums">
        <span className={cn(row.overdue && 'font-semibold text-danger')}>{formatDate(row.dueOn)}</span>
        {row.overdue ? <span className="ml-2 text-xs text-danger">{t('followUps.overdue')}</span> : null}
      </td>
      <td className="max-w-xs whitespace-pre-wrap px-3 py-3 text-sm text-text">{row.note}</td>
      <td className="px-3 py-3 text-sm">{row.assignedTo.fullName}</td>
      <td className="px-3 py-3">
        <StatusChip tone={STATUS_TONE[row.status]}>{te(`followUpStatus.${row.status}`)}</StatusChip>
      </td>
      <td className="px-3 py-3">
        {open && canWrite ? (
          <div className="flex flex-wrap justify-end gap-1.5">
            <Button type="button" size="sm" variant="secondary" onClick={() => onClose(row, 'done')}>
              {t('followUps.action.done')}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => onEdit(row)}>
              {t('followUps.action.edit')}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => onClose(row, 'cancelled')}>
              {t('followUps.action.cancel')}
            </Button>
          </div>
        ) : null}
      </td>
    </tr>
  );
}

/** `/outstanding/follow-ups` (T-1727 D3): the team's in-app follow-ups, newest due first, with Done, Cancel and Edit. */
export function FollowUpsPage() {
  const { t } = useAppTranslation('reports');
  const [params, setParams] = useSearchParams();
  const invalidate = useInvalidatePaymentTracking();
  const status = (STATUSES as readonly string[]).includes(params.get('status') ?? '') ? (params.get('status') as FollowUpStatus) : 'open';
  const owner: Owner = params.get('owner') === 'all' ? 'all' : 'mine';
  const due: Due = (DUES as readonly string[]).includes(params.get('due') ?? '') ? (params.get('due') as Due) : 'all';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const pageSize = [25, 50, 100].includes(Number(params.get('pageSize'))) ? Number(params.get('pageSize')) : 25;
  const [editing, setEditing] = useState<FollowUpView | null>(null);
  const [cancelling, setCancelling] = useState<FollowUpView | null>(null);
  const [reload, setReload] = useState(false);

  const today = todayIso();
  const dueBy = due === 'overdue' ? addDaysIso(today, -1) : due === 'today' ? today : due === 'week' ? addDaysIso(today, 6) : undefined;
  const list = useFollowUps({
    status,
    ...(owner === 'mine' ? { assignedTo: 'me' as const } : {}),
    ...(dueBy && status === 'open' ? { dueBy } : {}),
    page,
    pageSize,
  });

  const set = (name: string, value: string | null, resetPage = true) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === null) next.delete(name);
        else next.set(name, value);
        if (resetPage) next.delete('page');
        return next;
      },
      { replace: true },
    );

  const close = useMutation({
    mutationFn: ({ row, outcome }: { row: FollowUpView; outcome: 'done' | 'cancelled' }) =>
      closeFollowUp(row.side, row.id, { outcome, expectedVersion: row.version }),
  });

  async function closeRow(row: FollowUpView, outcome: 'done' | 'cancelled') {
    try {
      await close.mutateAsync({ row, outcome });
      toast({ tone: 'success', title: outcome === 'done' ? t('followUps.toast.done') : t('followUps.toast.cancelled') });
      void invalidate();
    } catch (e) {
      if (e instanceof ApiError && e.reason === 'PAYMENT_FOLLOW_UP_VERSION_CONFLICT') {
        setReload(true);
        void invalidate();
      } else {
        toast({ tone: 'danger', title: translateApiError(e) });
      }
    }
  }

  const rows = list.data?.data ?? [];

  return (
    <section aria-label={t('followUps.title')} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-surface p-3">
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">{t('followUps.filter.owner')}</span>
          <SegmentedControl
            aria-label={t('followUps.filter.owner')}
            options={[
              { value: 'mine', label: t('followUps.filter.mine') },
              { value: 'all', label: t('followUps.filter.all') },
            ]}
            value={owner}
            onValueChange={(v) => set('owner', v === 'all' ? 'all' : null)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">{t('followUps.filter.status')}</span>
          <SegmentedControl
            aria-label={t('followUps.filter.status')}
            options={STATUSES.map((s) => ({ value: s, label: t(`followUps.filter.statusOption.${s}`) }))}
            value={status}
            onValueChange={(v) => set('status', v === 'open' ? null : v)}
          />
        </div>
        {status === 'open' ? (
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium text-text">{t('followUps.filter.due')}</span>
            <SegmentedControl
              aria-label={t('followUps.filter.due')}
              options={DUES.map((d) => ({ value: d, label: t(`followUps.filter.dueOption.${d}`) }))}
              value={due}
              onValueChange={(v) => set('due', v === 'all' ? null : v)}
            />
          </div>
        ) : null}
      </div>

      {reload ? (
        <Alert
          tone="warning"
          title={t('followUps.conflict')}
          description={
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setReload(false);
                void list.refetch();
              }}
            >
              {t('followUps.reload')}
            </Button>
          }
        />
      ) : null}

      {list.isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : list.error ? (
        <Alert tone="danger" title={translateApiError(list.error)} />
      ) : rows.length === 0 ? (
        <EmptyState icon={CalendarCheck} title={t('followUps.empty.title')} description={t(`followUps.empty.body.${status}`)} />
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left">
              <caption className="sr-only">{t('followUps.caption')}</caption>
              <thead className="bg-surface-muted text-xs uppercase tracking-wide text-text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">{t('followUps.col.party')}</th>
                  <th scope="col" className="px-3 py-2 font-medium">{t('followUps.col.side')}</th>
                  <th scope="col" className="px-3 py-2 font-medium">{t('followUps.col.due')}</th>
                  <th scope="col" className="px-3 py-2 font-medium">{t('followUps.col.note')}</th>
                  <th scope="col" className="px-3 py-2 font-medium">{t('followUps.col.assignee')}</th>
                  <th scope="col" className="px-3 py-2 font-medium">{t('followUps.col.status')}</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">{t('followUps.col.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row) => (
                  <FollowUpRow key={row.id} row={row} onEdit={setEditing} onClose={(r, outcome) => (outcome === 'done' ? void closeRow(r, 'done') : setCancelling(r))} />
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={list.data?.page ?? 1}
            pageSize={list.data?.pageSize ?? pageSize}
            total={list.data?.total ?? 0}
            totalPages={list.data?.totalPages ?? 1}
            onPageChange={(p) => set('page', p <= 1 ? null : String(p), false)}
            onPageSizeChange={(size) => set('pageSize', String(size))}
            className="border-t border-border p-3"
          />
        </div>
      )}

      {editing ? <FollowUpDialog side={editing.side} followUp={editing} open onOpenChange={(open) => !open && setEditing(null)} /> : null}
      <ConfirmDialog
        open={cancelling !== null}
        onOpenChange={(open) => !open && setCancelling(null)}
        title={t('followUps.cancelConfirm.title')}
        description={cancelling ? t('followUps.cancelConfirm.body', { party: cancelling.partyName }) : ''}
        confirmLabel={t('followUps.cancelConfirm.confirm')}
        cancelLabel={t('followUps.cancelConfirm.keep')}
        tone="danger"
        onConfirm={async () => {
          if (cancelling) await closeRow(cancelling, 'cancelled');
          setCancelling(null);
        }}
      />
    </section>
  );
}
