import type { ValuationMethod, ValuationMethodsResponse } from '@books/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useValuationMethods } from '../../../entities/stock/index.js';
import { inventoryKeys, putValuationMethod } from '../../../shared/api/inventory.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { enumLabel, translateApiError, useInventoryTranslation } from '../../../shared/i18n/index.js';
import {
  Alert,
  ApiErrorState,
  ConfirmDialog,
  Select,
  Skeleton,
  StatusChip,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
  toast,
} from '../../../shared/ui/index.js';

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
      <Table maxHeight="none" className="min-w-[34rem]">
        <caption className="sr-only">{t('inventory:valuation.caption')}</caption>
        <TableHeader>
          <tr>
            <TableColumn>{t('inventory:valuation.col.year')}</TableColumn>
            <TableColumn>{t('inventory:valuation.col.method')}</TableColumn>
            <TableColumn>{t('inventory:valuation.col.source')}</TableColumn>
            <TableColumn>{t('inventory:valuation.col.change')}</TableColumn>
          </tr>
        </TableHeader>
        <TableBody>
          {years.map((year) => {
            const editable = canEdit && year.changeable;
            return (
              <TableRow key={year.financialYearId} data-testid={`valuation-row-${year.label}`}>
                <TableCell rowHeader className="font-medium">{year.label}</TableCell>
                <TableCell>{enumLabel(t, 'valuationMethod', year.method)}</TableCell>
                <TableCell>
                  <StatusChip tone={year.source === 'set' ? 'info' : 'neutral'}>{t(`inventory:valuation.source.${year.source}`)}</StatusChip>
                </TableCell>
                <TableCell>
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
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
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
