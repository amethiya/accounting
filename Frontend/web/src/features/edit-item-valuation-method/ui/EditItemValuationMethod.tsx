import type { ItemValuationMethods, ValuationMethod } from '@books/shared';
import { useMemo, useState } from 'react';

import { getItemValuationMethods, putItemValuationMethod } from '../../../shared/api/inventory.js';
import { useModuleMutation, useModuleQuery } from '../../../shared/hooks/useModuleData.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { enumLabel, useInventoryTranslation } from '../../../shared/i18n/index.js';
import { ApiErrorState, ConfirmDialog, PlainTable, SectionCard, Select, col, toast } from '../../../shared/ui/index.js';

type Year = ItemValuationMethods['years'][number];

const COMPANY = 'company';
const METHODS: ValuationMethod[] = ['weighted_average', 'fifo'];

/**
 * How one item's stock is valued, year by year (T-6606): like the rest of the company, or its own way. The same rule as
 * for the company holds: a year that already moved stock of this item is locked.
 */
export function EditItemValuationMethod({ itemId }: { itemId: string }) {
  const { t } = useInventoryTranslation();
  const canEdit = usePermission('settings.edit');
  const query = useModuleQuery(['inventory', 'item-valuation', itemId], (signal) => getItemValuationMethods(itemId, signal));
  const save = useModuleMutation(({ year, method }: { year: Year; method: ValuationMethod | null }) => putItemValuationMethod(itemId, year.financialYearId, method));
  const [pending, setPending] = useState<{ year: Year; method: ValuationMethod | null } | null>(null);

  const columns = useMemo(
    () => [
      col<Year>('year', t('inventory:valuation.col.year'), (y) => <span className="font-medium">{y.label}</span>, { mobile: 'title' }),
      col<Year>('method', t('inventory:valuation.col.method'), (y) => (
        <div className="flex flex-col gap-1">
          <Select
            aria-label={t('inventory:valuation.selectLabel', { fy: y.label })}
            className="w-full md:w-80"
            disabled={!canEdit || !y.changeable}
            options={[
              { value: COMPANY, label: t('inventory:valuation.asCompany', { method: enumLabel(t, 'valuationMethod', y.companyMethod) }) },
              ...METHODS.map((m) => ({ value: m, label: enumLabel(t, 'valuationMethod', m) })),
            ]}
            value={y.own ?? COMPANY}
            onValueChange={(v) => {
              const method = METHODS.find((m) => m === v) ?? null;
              if (method !== y.own) setPending({ year: y, method });
            }}
          />
          {!y.changeable && y.lockedReason ? <span className="text-xs text-text-muted">{t(`inventory:valuation.locked.${y.lockedReason}`)}</span> : null}
        </div>
      )),
    ],
    [t, canEdit],
  );

  return (
    <SectionCard title={t('inventory:valuation.itemTitle')} description={t('inventory:valuation.itemBody')}>
      {query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('inventory:valuation.what')} />
      ) : (
        <PlainTable<Year> tableId="inventory.item.valuation" rows={query.data?.years ?? []} loading={query.isLoading} getRowId={(y) => y.financialYearId} emptyTitle="" columns={columns} />
      )}
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => (open ? undefined : setPending(null))}
        title={t('inventory:valuation.confirm.title', { fy: pending?.year.label ?? '' })}
        description={t('inventory:valuation.itemConfirm', { fy: pending?.year.label ?? '' })}
        confirmLabel={t('inventory:valuation.confirm.action')}
        onConfirm={async () => {
          if (!pending) return;
          await save.mutateAsync(pending);
          toast({ tone: 'success', title: t('inventory:valuation.toast.saved', { fy: pending.year.label }) });
        }}
      />
    </SectionCard>
  );
}
