import { SMALL_BALANCE_ITEMS_MAX, SMALL_BALANCE_MAX, SMALL_BALANCE_SIDES, smallBalancesQuery } from '@books/shared';
import type { SmallBalanceItem, SmallBalanceSide, SmallBalanceWriteOff } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { CheckCircle2, Eraser } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { expensePath } from '../../entities/expense/index.js';
import { billPath } from '../../entities/purchase-document/index.js';
import { invoicePath } from '../../entities/sales-document/index.js';
import { SmallBalanceStateChip, useCancelSmallBalance, useMatchSmallBalance, useSmallBalances } from '../../entities/small-balance/index.js';
import { ClearSmallBalancesDialog } from '../../features/clear-small-balances/index.js';
import { useAllPermissions } from '../../shared/hooks/useAllPermissions.js';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue.js';
import { translateApiError, useBankingTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, sumMoney } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, Button, DataTable, EmptyState, FormField, MoneyField, ReasonDialog, SectionCard, SegmentedControl, toast } from '../../shared/ui/index.js';

const LINK = 'font-medium underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const noSort = { sort: null, onSortChange: () => undefined } as const;
const DOCUMENT_PATH = { sales_invoice: invoicePath, purchase_bill: billPath, expense: expensePath } as const;
const keyOf = (i: SmallBalanceItem): string => `${i.targetType}:${i.targetId}`;

/** `/banking/small-balances` (T-5503): invoices and bills that are paid except for a few rupees, ticked and cleared together. */
export function BankingSmallBalancesPage() {
  const { t } = useBankingTranslation();
  const [side, setSide] = useState<SmallBalanceSide>('customers');
  const [limit, setLimit] = useState('10.00');
  const typed = useDebouncedValue(limit, 300);
  const query = smallBalancesQuery.safeParse({ side, upTo: typed });
  const balances = useSmallBalances(side, query.success ? query.data.upTo : null);
  const canClear = useAllPermissions(['banking.edit', 'accounting.create']);
  const canUndo = useAllPermissions(['banking.edit']);
  const match = useMatchSmallBalance();
  const cancel = useCancelSmallBalance();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [undoing, setUndoing] = useState<SmallBalanceWriteOff | null>(null);

  const items = (query.success ? balances.data?.items : undefined) ?? [];
  // Only what is on the list now counts as chosen, even if a row changed since it was ticked.
  const chosen = items.filter((i) => selected.has(keyOf(i)));
  const tooMany = chosen.length > SMALL_BALANCE_ITEMS_MAX;

  const columns = useMemo<ColumnDef<SmallBalanceItem, unknown>[]>(
    () => [
      { id: 'party', header: t('banking:smallBalances.col.party'), cell: ({ row }) => <span className="font-medium">{row.original.partyName}</span>, meta: { mobile: 'title', label: t('banking:smallBalances.col.party') } },
      {
        id: 'document',
        header: t('banking:smallBalances.col.document'),
        cell: ({ row }) => (
          <Link to={DOCUMENT_PATH[row.original.targetType](row.original.targetId)} className={LINK}>
            {row.original.number}
          </Link>
        ),
        meta: { mobile: 'subtitle', label: t('banking:smallBalances.col.document') },
      },
      { id: 'date', header: t('banking:smallBalances.col.date'), cell: ({ row }) => formatDate(row.original.date), meta: { kind: 'date', mobile: 'detail', label: t('banking:smallBalances.col.date') } },
      { id: 'total', header: t('banking:smallBalances.col.total'), cell: ({ row }) => formatMoney(row.original.total), meta: { kind: 'money', align: 'right', mobile: 'detail', label: t('banking:smallBalances.col.total') } },
      { id: 'balance', header: t('banking:smallBalances.col.balance'), cell: ({ row }) => <span className="font-medium">{formatMoney(row.original.balance)}</span>, meta: { kind: 'money', align: 'right', mobile: 'detail', label: t('banking:smallBalances.col.balance') } },
    ],
    [t],
  );
  const recentColumns = useMemo<ColumnDef<SmallBalanceWriteOff, unknown>[]>(
    () => [
      { id: 'party', header: t('banking:smallBalances.col.party'), cell: ({ row }) => <span className="font-medium">{row.original.partyName}</span>, meta: { mobile: 'title', label: t('banking:smallBalances.col.party') } },
      { id: 'date', header: t('banking:smallBalances.col.date'), cell: ({ row }) => formatDate(row.original.date), meta: { kind: 'date', mobile: 'subtitle', label: t('banking:smallBalances.col.date') } },
      { id: 'documents', header: t('banking:smallBalances.col.documents'), cell: ({ row }) => row.original.documents.join(', '), meta: { mobile: 'detail', label: t('banking:smallBalances.col.documents') } },
      { id: 'amount', header: t('banking:smallBalances.col.amount'), cell: ({ row }) => <span className="font-medium">{formatMoney(row.original.amount)}</span>, meta: { kind: 'money', align: 'right', mobile: 'detail', label: t('banking:smallBalances.col.amount') } },
      {
        id: 'voucher',
        header: t('banking:smallBalances.col.voucher'),
        cell: ({ row }) => (
          <Link to={`/accounting/vouchers/${row.original.voucherId}`} className={LINK}>
            {row.original.voucherNumber ?? t('banking:smallBalances.state.draft')}
          </Link>
        ),
        meta: { mobile: 'detail', label: t('banking:smallBalances.col.voucher') },
      },
      { id: 'state', header: t('banking:smallBalances.col.state'), cell: ({ row }) => <SmallBalanceStateChip state={row.original.state} />, meta: { kind: 'status', mobile: 'detail', label: t('banking:smallBalances.col.state') } },
    ],
    [t],
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end gap-4">
        <SegmentedControl
          aria-label={t('banking:smallBalances.side.label')}
          options={SMALL_BALANCE_SIDES.map((s) => ({ value: s, label: t(`banking:smallBalances.side.${s}`) }))}
          value={side}
          onValueChange={(v) => {
            setSide(v as SmallBalanceSide);
            setSelected(new Set());
          }}
        />
        <FormField
          label={t('banking:smallBalances.limit')}
          className="w-56"
          {...(query.success ? {} : { error: t('banking:smallBalances.limitError', { max: formatMoney(SMALL_BALANCE_MAX) }) })}
        >
          <MoneyField value={limit} onChange={setLimit} />
        </FormField>
      </div>

      {balances.isError ? (
        <ApiErrorState error={balances.error} onRetry={() => void balances.refetch()} what={t('banking:smallBalances.what')} />
      ) : (
        <>
          <SectionCard
            title={t('banking:smallBalances.list.title')}
            description={t('banking:smallBalances.list.description')}
            actions={
              canClear ? (
                <Button type="button" disabled={chosen.length === 0 || tooMany} onClick={() => setConfirming(true)}>
                  <Eraser aria-hidden="true" className="size-4" />
                  {chosen.length > 0
                    ? t('banking:smallBalances.clearChosen', { count: chosen.length, total: formatMoney(sumMoney(chosen.map((i) => i.balance))) })
                    : t('banking:smallBalances.clear')}
                </Button>
              ) : null
            }
          >
            <div className="flex flex-col gap-3">
              {tooMany ? <Alert tone="warning" title={t('banking:smallBalances.tooMany', { max: SMALL_BALANCE_ITEMS_MAX })} /> : null}
              <DataTable
                {...noSort}
                columns={columns}
                data={items}
                loading={query.success && balances.isPending}
                getRowId={keyOf}
                {...(items.length > 0 && balances.data ? { totals: { label: t('banking:smallBalances.col.sum'), cells: { balance: formatMoney(balances.data.total) } } } : {})}
                {...(canClear
                  ? {
                      selection: {
                        selectedIds: selected,
                        onSelectedIdsChange: setSelected,
                        getRowLabel: (i: SmallBalanceItem) => `${i.partyName}, ${i.number}, ${formatMoney(i.balance)}`,
                      },
                    }
                  : {})}
                emptyState={<EmptyState variant="inline" icon={CheckCircle2} title={t('banking:smallBalances.empty')} description={t('banking:smallBalances.emptyHint')} />}
              />
            </div>
          </SectionCard>
          <SectionCard title={t('banking:smallBalances.recent.title')} description={t('banking:smallBalances.recent.description')}>
            <DataTable
              {...noSort}
              columns={recentColumns}
              data={balances.data?.recent ?? []}
              loading={query.success && balances.isPending}
              getRowId={(w) => w.id}
              emptyState={<EmptyState variant="inline" title={t('banking:smallBalances.recent.empty')} />}
              rowActions={(row) =>
                canUndo && row.state !== 'cancelled' ? (
                  <div className="flex justify-end gap-2">
                    {row.state === 'waiting' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={match.isPending}
                        onClick={() =>
                          match.mutate(row.id, {
                            onSuccess: (w) => toast({ tone: w.state === 'done' ? 'success' : 'info', title: t(w.state === 'done' ? 'banking:smallBalances.match.done' : 'banking:smallBalances.match.none') }),
                            onError: (error) => toast({ tone: 'danger', title: translateApiError(error) }),
                          })
                        }
                      >
                        {t('banking:smallBalances.match.button')}
                      </Button>
                    ) : null}
                    <Button type="button" size="sm" variant="outline" onClick={() => setUndoing(row)}>
                      {t('banking:smallBalances.undo.button')}
                    </Button>
                  </div>
                ) : null
              }
            />
          </SectionCard>
        </>
      )}

      {confirming && chosen.length > 0 ? (
        <ClearSmallBalancesDialog
          side={side}
          items={chosen}
          canPost={balances.data?.canPost ?? false}
          onClose={() => setConfirming(false)}
          onDone={() => {
            setConfirming(false);
            setSelected(new Set());
          }}
        />
      ) : null}
      {undoing ? (
        <ReasonDialog
          open
          onOpenChange={(open) => !open && setUndoing(null)}
          tone="danger"
          minLength={3}
          title={t('banking:smallBalances.undo.title')}
          description={t('banking:smallBalances.undo.description', { party: undoing.partyName, amount: formatMoney(undoing.amount) })}
          reasonLabel={t('banking:smallBalances.undo.reason')}
          confirmLabel={t('banking:smallBalances.undo.confirm')}
          cancelLabel={t('banking:smallBalances.undo.keep')}
          onSubmit={async (reason) => {
            await cancel.mutateAsync({ id: undoing.id, reason });
            setUndoing(null);
            toast({ tone: 'success', title: t('banking:smallBalances.undo.done') });
          }}
        />
      ) : null}
    </div>
  );
}
