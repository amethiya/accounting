import type { BankRuleResponse } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus, Repeat, Wand2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { useApplyBankRules, useBankRules, useRemoveBankRule, useSetBankRuleStatus } from '../../entities/bank-rule/index.js';
import { BankRuleDialog } from '../../features/save-bank-rule/index.js';
import { useAllPermissions } from '../../shared/hooks/useAllPermissions.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useStatementTranslation } from '../../shared/i18n/index.js';
import type { StatementT } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { ApiErrorState, Button, ConfirmDialog, DataTable, EmptyState, StatusChip, toast } from '../../shared/ui/index.js';

const LINK = 'font-medium underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** "Money out, HDFC Current, ₹10,000.00 to ₹20,000.00": the other conditions in words. */
function conditionText(t: StatementT, r: BankRuleResponse): string {
  const min = r.amountMin ? formatMoney(r.amountMin) : null;
  const max = r.amountMax ? formatMoney(r.amountMax) : null;
  const amount = min && max ? t('statement:rules.between', { min, max }) : min ? t('statement:rules.from', { min }) : max ? t('statement:rules.upTo', { max }) : null;
  return [t(`statement:rules.direction.${r.direction}`), r.bankAccount?.name, amount].filter(Boolean).join(', ');
}

/** `/statement/rules` (T-5501): what the app has been told to remember about bank lines. A rule fills lines in; it never posts them. */
export function BankRulesPage() {
  const { t } = useStatementTranslation();
  const rules = useBankRules();
  const canEdit = usePermission('statement.edit');
  // Choosing where lines go reads the accounts and parties.
  const canSave = useAllPermissions(['statement.edit', 'masters.view']);
  const apply = useApplyBankRules();
  const setStatus = useSetBankRuleStatus();
  const remove = useRemoveBankRule();
  const [editing, setEditing] = useState<BankRuleResponse | 'new' | null>(null);
  const [removing, setRemoving] = useState<BankRuleResponse | null>(null);
  const failed = (error: unknown) => toast({ tone: 'danger', title: translateApiError(error) });

  const columns = useMemo<ColumnDef<BankRuleResponse, unknown>[]>(
    () => [
      { id: 'words', header: t('statement:rules.words.label'), cell: ({ row }) => <span className="font-medium">{row.original.matchText}</span>, meta: { mobile: 'title', label: t('statement:rules.words.label') } },
      { id: 'when', header: t('statement:rules.col.when'), cell: ({ row }) => conditionText(t, row.original), meta: { mobile: 'subtitle', label: t('statement:rules.col.when') } },
      {
        id: 'goesTo',
        header: t('statement:rules.goesTo'),
        cell: ({ row }) => row.original.goesTo?.name ?? <StatusChip tone="warning">{t('statement:rules.noTarget')}</StatusChip>,
        meta: { mobile: 'detail', label: t('statement:rules.goesTo') },
      },
      {
        id: 'filled',
        header: t('statement:rules.col.filled'),
        cell: ({ row }) => (row.original.lastFilledOn ? t('statement:rules.filledOn', { count: row.original.filledCount, date: formatDate(row.original.lastFilledOn) }) : t('statement:rules.notYet')),
        meta: { mobile: 'detail', label: t('statement:rules.col.filled') },
      },
      {
        id: 'status',
        header: t('statement:rules.col.status'),
        cell: ({ row }) => <StatusChip tone={row.original.status === 'active' ? 'success' : 'neutral'}>{t(`statement:rules.status.${row.original.status}`)}</StatusChip>,
        meta: { kind: 'status', mobile: 'detail', label: t('statement:rules.col.status') },
      },
    ],
    [t],
  );

  const addButton = canSave ? (
    <Button type="button" onClick={() => setEditing('new')}>
      <Plus aria-hidden="true" className="size-4" />
      {t('statement:rules.add')}
    </Button>
  ) : undefined;
  const items = rules.data ?? [];

  if (rules.isError) return <ApiErrorState error={rules.error} onRetry={() => void rules.refetch()} what={t('statement:rules.what')} />;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-text-muted">
          {t('statement:rules.intro')}{' '}
          <Link to="/statement/transactions?assignment=all&filledBy=rule" className={LINK}>
            {t('statement:rules.seeFilled')}
          </Link>
        </p>
        {items.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {canEdit ? (
              <Button
                type="button"
                variant="outline"
                loading={apply.isPending}
                onClick={() =>
                  apply.mutate(undefined, {
                    onSuccess: (r) => toast({ tone: r.filled > 0 ? 'success' : 'info', title: r.filled > 0 ? t('statement:rules.filled', { count: r.filled }) : t('statement:rules.nothingToFill') }),
                    onError: failed,
                  })
                }
              >
                <Wand2 aria-hidden="true" className="size-4" />
                {t('statement:rules.fillNow')}
              </Button>
            ) : null}
            {addButton}
          </div>
        ) : null}
      </div>
      <DataTable
        columns={columns}
        data={items}
        loading={rules.isPending}
        sort={null}
        onSortChange={() => undefined}
        getRowId={(r) => r.id}
        emptyState={<EmptyState icon={Repeat} title={t('statement:rules.empty')} description={t('statement:rules.emptyHint')} action={addButton} />}
        {...(canEdit
          ? {
              rowActions: (row: BankRuleResponse) => (
                <div className="flex justify-end gap-2">
                  {canSave ? (
                    <Button type="button" size="sm" variant="outline" onClick={() => setEditing(row)}>
                      {t('statement:rules.edit')}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={setStatus.isPending}
                    onClick={() => setStatus.mutate({ id: row.id, status: row.status === 'active' ? 'paused' : 'active' }, { onError: failed })}
                  >
                    {t(row.status === 'active' ? 'statement:rules.pause' : 'statement:rules.resume')}
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setRemoving(row)}>
                    {t('statement:rules.remove')}
                  </Button>
                </div>
              ),
            }
          : {})}
      />
      {editing ? <BankRuleDialog rule={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
      {removing ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setRemoving(null)}
          tone="danger"
          title={t('statement:rules.removeTitle', { words: removing.matchText })}
          description={t('statement:rules.removeHint')}
          confirmLabel={t('statement:rules.remove')}
          pending={remove.isPending}
          onConfirm={async () => {
            await remove.mutateAsync(removing.id).then(() => toast({ tone: 'success', title: t('statement:rules.removed') }), failed);
            setRemoving(null);
          }}
        />
      ) : null}
    </div>
  );
}
