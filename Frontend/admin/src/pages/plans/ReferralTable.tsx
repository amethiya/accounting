import { referralStatus } from '@books/shared';
import type { ReferralStatus, ReferralView } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgePercent, Gift, HandCoins, SearchX, Store } from 'lucide-react';
import { useMemo, useState } from 'react';

import { LoadFailed } from './PlansFrame.js';
import { REFERRAL_KEY } from './referralKeys.js';
import { declineReferral, listReferrals } from '../../shared/api/index.js';
import { useListControls } from '../../shared/hooks/useListControls.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import {
  Alert, Button, DataTable, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, EmptyState, FormField, StatCard, StatusChip, Textarea, toast,
} from '../../shared/ui/index.js';
import type { DataTableProps, StatusChipTone } from '../../shared/ui/index.js';

const STATUSES = referralStatus.options;
const TONE: Record<ReferralStatus, StatusChipTone> = { joined: 'info', earned: 'success', declined: 'neutral' };

/** Every referral, with what the offer has cost so far. */
export function ReferralTable() {
  const { t } = useAppTranslation('referral');
  const canDecline = usePermission('plans.approve');
  const list = useListControls(50);
  const [status, setStatus] = useState<ReferralStatus>();
  const [declining, setDeclining] = useState<ReferralView | null>(null);
  const { page, pageSize, search = '' } = list.params;
  const params = { page, pageSize, search, ...(status ? { status } : {}) };
  const query = useQuery({ queryKey: [...REFERRAL_KEY, 'list', params], queryFn: ({ signal }) => listReferrals(params, signal), placeholderData: (previous) => previous });
  const totals = query.data?.totals;

  const columns = useMemo<DataTableProps<ReferralView>['columns']>(
    () => [
      { id: 'friend', header: t('staff.list.friend'), meta: { mobile: 'title' }, cell: ({ row }) => <span className="font-medium text-text">{row.original.friend.name}</span> },
      { id: 'referrer', header: t('staff.list.referrer'), meta: { mobile: 'subtitle' }, cell: ({ row }) => row.original.referrer.name },
      { id: 'code', header: t('staff.list.code'), meta: { mobile: 'detail' }, cell: ({ row }) => <span className="font-mono">{row.original.code}</span> },
      { id: 'joined', header: t('staff.list.joined'), meta: { kind: 'date', mobile: 'detail' }, cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.joinedOn)}</span> },
      { id: 'reward', header: t('staff.list.reward'), meta: { kind: 'money', mobile: 'detail' }, cell: ({ row }) => <span className="tabular-nums">{formatMoney(row.original.referrerReward)}</span> },
      {
        id: 'status',
        header: t('staff.list.status'),
        meta: { kind: 'status', mobile: 'detail' },
        cell: ({ row }) => (
          <span className="flex flex-col items-start gap-1">
            <StatusChip tone={TONE[row.original.status]}>{t(`staff.status.${row.original.status}`)}</StatusChip>
            {row.original.declineReason ? <span className="text-xs text-text-muted">{row.original.declineReason}</span> : null}
          </span>
        ),
      },
      ...(canDecline
        ? [
            {
              id: 'actions',
              header: () => <span className="sr-only">{t('staff.decline.action')}</span>,
              meta: { mobile: 'detail' as const },
              cell: ({ row }: { row: { original: ReferralView } }) =>
                row.original.status === 'joined' ? (
                  <Button size="sm" variant="outline" onClick={() => setDeclining(row.original)}>
                    {t('staff.decline.action')}
                  </Button>
                ) : null,
            },
          ]
        : []),
    ],
    [t, canDecline],
  );

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Store} tone="info" loading={query.isLoading} label={t('staff.totals.joined')} value={totals?.joined ?? '—'} />
        <StatCard icon={Gift} tone="success" loading={query.isLoading} label={t('staff.totals.earned')} value={totals?.earned ?? '—'} />
        <StatCard icon={HandCoins} tone="warning" loading={query.isLoading} label={t('staff.totals.given')} value={totals ? formatMoney(totals.given) : '—'} />
        <StatCard icon={BadgePercent} tone="primary" loading={query.isLoading} label={t('staff.totals.used')} value={totals ? formatMoney(totals.used) : '—'} />
      </div>
      <DataTable<ReferralView>
        tableId="admin-referrals"
        columns={columns}
        {...list.table(query, t('staff.list.search'), <LoadFailed query={query} />)}
        filters={{
          fields: [{ type: 'select', name: 'status', label: t('staff.list.status'), placeholder: t('staff.list.anyStatus'), options: STATUSES.map((s) => ({ value: s, label: t(`staff.status.${s}`) })) }],
          values: { status },
          onApply: (values) => {
            setStatus(STATUSES.find((s) => s === values.status));
            list.firstPage();
          },
        }}
        getRowId={(r) => r.id}
        maxHeight="none"
        emptyState={
          search !== '' || status ? (
            <EmptyState variant="search" icon={SearchX} title={t('staff.list.noMatch')} />
          ) : (
            <EmptyState variant="inline" icon={Gift} title={t('staff.list.empty')} description={t('staff.list.emptyHint')} />
          )
        }
      />
      {declining ? <DeclineDialog referral={declining} onClose={() => setDeclining(null)} /> : null}
    </>
  );
}

function DeclineDialog({ referral, onClose }: { referral: ReferralView; onClose: () => void }) {
  const { t } = useAppTranslation(['referral', 'common']);
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const valid = reason.trim().length >= 3;
  const decline = useMutation({
    mutationFn: () => declineReferral(referral.id, reason.trim()),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: REFERRAL_KEY });
      toast({ tone: 'success', title: t('referral:staff.decline.done') });
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => (open || decline.isPending ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('referral:staff.decline.title')}</DialogTitle>
          <DialogDescription>{t('referral:staff.decline.text', { referrer: referral.referrer.name, friend: referral.friend.name })}</DialogDescription>
        </DialogHeader>
        {decline.error ? <Alert tone="danger" title={translateApiError(decline.error)} /> : null}
        <FormField label={t('referral:staff.decline.reason')} required {...(tried && !valid ? { error: t('referral:staff.decline.reasonError') } : {})}>
          <Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </FormField>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={decline.isPending}>
            {t('common:actions.cancel')}
          </Button>
          <Button
            variant="danger"
            loading={decline.isPending}
            onClick={() => {
              setTried(true);
              if (valid) decline.mutate();
            }}
          >
            {t('referral:staff.decline.action')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
