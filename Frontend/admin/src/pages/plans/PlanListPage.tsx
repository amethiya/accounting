import type { PlanStatus, PlanView } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { Plus, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { LoadFailed, PlansFrame, useSeller } from './PlansFrame.js';
import { BILLING_KEY, usePlanText } from '../../entities/billing/index.js';
import { listPlans } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, DataTable, EmptyState, SegmentedControl, StatusChip } from '../../shared/ui/index.js';
import type { DataTableProps, StatusChipTone } from '../../shared/ui/index.js';

const PLAN_TONE: Record<PlanStatus, StatusChipTone> = { draft: 'warning', active: 'success', archived: 'neutral' };

/** `/plans`: everything this seller sells, drafts included. */
export function PlanListPage() {
  const { t } = useAppTranslation('plans');
  const text = usePlanText();
  const navigate = useNavigate();
  const isPartner = useSeller() === 'partner';
  const canCreate = usePermission('plans.create');
  const [status, setStatus] = useState<PlanStatus | 'all'>('all');
  const query = useQuery({ queryKey: [...BILLING_KEY, 'plans'], queryFn: ({ signal }) => listPlans(signal) });
  const plans = query.data ?? [];

  const columns = useMemo<DataTableProps<PlanView>['columns']>(
    () => [
      {
        id: 'name',
        header: t('list.name'),
        meta: { mobile: 'title' },
        cell: ({ row }) => (
          <Link to={`/plans/${row.original.id}`} className="font-medium text-text hover:underline" onClick={(e) => e.stopPropagation()}>
            {row.original.name}
          </Link>
        ),
      },
      ...(isPartner ? [] : [{ id: 'for', header: t('list.for'), meta: { mobile: 'subtitle' }, cell: ({ row }) => t(`audiences.${row.original.audience}`) } satisfies DataTableProps<PlanView>['columns'][number]]),
      { id: 'price', header: t('list.price'), meta: { mobile: 'detail' }, cell: ({ row }) => <span className="tabular-nums">{text.price(row.original)}</span> },
      { id: 'trial', header: t('list.trial'), meta: { mobile: 'detail' }, cell: ({ row }) => (row.original.trialDays === 0 ? t('list.noTrial') : t('list.days', { count: row.original.trialDays })) },
      { id: 'customers', header: t('list.customers'), meta: { mobile: 'detail' }, cell: ({ row }) => <span className="tabular-nums">{row.original.subscriberCount}</span> },
      {
        id: 'status',
        header: t('list.status'),
        meta: { kind: 'status', mobile: 'detail' },
        cell: ({ row }) => <StatusChip tone={PLAN_TONE[row.original.status]}>{t(`status.${row.original.status}`)}</StatusChip>,
      },
    ],
    // `text` only depends on the language, which also changes `t`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, isPartner],
  );

  return (
    <PlansFrame
      tab="plans"
      action={
        canCreate ? (
          <Button asChild>
            <Link to="/plans/new">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('list.new')}
            </Link>
          </Button>
        ) : undefined
      }
    >
      {plans.some((p) => p.status === 'draft') ? <Alert tone="info" title={t('list.draftHint')} /> : null}
      <DataTable<PlanView>
        tableId="admin-plans"
        columns={columns}
        data={plans.filter((p) => status === 'all' || p.status === status)}
        loading={query.isLoading}
        error={query.isError ? <LoadFailed query={query} /> : undefined}
        toolbarStart={
          <SegmentedControl
            aria-label={t('list.filter')}
            value={status}
            onValueChange={(v) => setStatus(v as PlanStatus | 'all')}
            options={[
              { value: 'all', label: t('list.all') },
              ...(['active', 'draft', 'archived'] as const).map((s) => ({ value: s, label: t(`status.${s}`) })),
            ]}
          />
        }
        getRowId={(p) => p.id}
        onRowClick={(p) => navigate(`/plans/${p.id}`)}
        maxHeight="none"
        emptyState={
          <EmptyState
            variant="inline"
            icon={Wallet}
            title={t('list.empty')}
            description={t(isPartner ? 'list.partnerEmptyHint' : 'list.emptyHint')}
          />
        }
      />
    </PlansFrame>
  );
}
