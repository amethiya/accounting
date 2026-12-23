import type { ValuationMethod, ValuationMethodsResponse } from '@books/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useValuationMethods } from '../../../entities/stock/index.js';
import { inventoryKeys, putValuationMethod } from '../../../shared/api/inventory.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { enumLabel, translateApiError, useInventoryTranslation } from '../../../shared/i18n/index.js';
import { Alert, ApiErrorState, ConfirmDialog, Select, Skeleton, StatusChip, toast } from '../../../shared/ui/index.js';

type Year = ValuationMethodsResponse['years'][number];

export interface EditValuationMethodProps {
  /** `settings.edit`: without it every select is read-only. UI convenience; the server decides. */
  canEdit: boolean;
}

const METHODS: ValuationMethod[] = ['weighted_average', 'fifo'];

/**
 * Valuation method per financial year (T-1207 D6): one row per year with the method, where it came
 * from (set, inherited, default) and a select enabled only when the server says the year is
 * `changeable` and the caller may edit settings. A locked year shows its reason. A change asks for
 * confirmation first ("Applies to every stock value in {{fy}}").
 */
export function EditValuationMethod({ canEdit }: EditValuationMethodProps) {
  const { t } = useInventoryTranslation();
  const query = useValuationMethods();
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  const [pending, setPending] = useState<{ year: Year; method: ValuationMethod } | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (query.isPending) {
    return <Skeleton className="h-40 w-full" />;
  }
  if (query.isError) {
    return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('inventory:valuation.what')} />;
  }

  async function confirm() {
    if (!pending) return;
    setError(null);
    try {
      const next = await putValuationMethod(pending.year.financialYearId, pending.method);
      queryClient.setQueryData(inventoryKeys.methods(companyKey), next);
      // Stock tables and ledgers carry the method; drop them so the next read is current.
      await queryClient.invalidateQueries({ queryKey: inventoryKeys.company(companyKey) });
      toast({ tone: 'success', title: t('inventory:valuation.toast.saved', { fy: pending.year.label }) });
    } catch (caught) {
      const text = translateApiError(caught);
      setError(text);
      toast({ tone: 'danger', title: t('inventory:valuation.toast.failed'), description: text });
      throw caught;
    }
  }

  const years = query.data.years;

  return (
    <div className="flex flex-col gap-4">
      {canEdit ? null : <Alert tone="info" title={t('inventory:valuation.readOnly')} />}
      {error ? <Alert tone="danger" title={error} /> : null}
      <div className="overflow-x-auto rounded-md border border-border bg-surface">
        <table className="w-full min-w-[34rem] border-collapse text-sm">
          <caption className="sr-only">{t('inventory:valuation.caption')}</caption>
          <thead className="bg-header text-xs font-semibold text-header-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium">{t('inventory:valuation.col.year')}</th>
              <th scope="col" className="px-3 py-2 text-left font-medium">{t('inventory:valuation.col.method')}</th>
              <th scope="col" className="px-3 py-2 text-left font-medium">{t('inventory:valuation.col.source')}</th>
              <th scope="col" className="px-3 py-2 text-left font-medium">{t('inventory:valuation.col.change')}</th>
            </tr>
          </thead>
          <tbody>
            {years.map((year) => {
              const editable = canEdit && year.changeable;
              return (
                <tr key={year.financialYearId} className="border-t border-border" data-testid={`valuation-row-${year.label}`}>
                  <th scope="row" className="px-3 py-2 text-left font-medium">{year.label}</th>
                  <td className="px-3 py-2">{enumLabel(t, 'valuationMethod', year.method)}</td>
                  <td className="px-3 py-2">
                    <StatusChip tone={year.source === 'set' ? 'info' : 'neutral'}>{t(`inventory:valuation.source.${year.source}`)}</StatusChip>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-col gap-1">
                      <Select
                        aria-label={t('inventory:valuation.selectLabel', { fy: year.label })}
                        className="w-52"
                        disabled={!editable}
                        options={METHODS.map((m) => ({ value: m, label: enumLabel(t, 'valuationMethod', m) }))}
                        value={year.method}
                        onValueChange={(m) => {
                          if (m !== year.method) {
                            setError(null);
                            setPending({ year, method: m as ValuationMethod });
                          }
                        }}
                      />
                      {!year.changeable && year.lockedReason ? (
                        <span className="text-xs text-text-muted">{t(`inventory:valuation.locked.${year.lockedReason}`)}</span>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={t('inventory:valuation.confirm.title', { fy: pending?.year.label ?? '' })}
        description={t('inventory:valuation.confirm.body', { fy: pending?.year.label ?? '' })}
        confirmLabel={t('inventory:valuation.confirm.action')}
        onConfirm={confirm}
      />
    </div>
  );
}
