import type { SupplierScoreRow } from '@books/shared';
import { useState } from 'react';

import { getSupplierScores } from '../../shared/api/procurement.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useProcurementTranslation } from '../../shared/i18n/index.js';
import { isIsoDate, todayIso } from '../../shared/lib/dates.js';
import { ApiErrorState, FormField, Input, PlainTable, col } from '../../shared/ui/index.js';

const ENDS = ['from', 'to'] as const;

/** `/procurement/suppliers`: who delivers on time, and how much goes back. */
export function SupplierScoresPage() {
  const { t } = useProcurementTranslation();
  const [range, setRange] = useState({ from: `${todayIso().slice(0, 4)}-01-01`, to: todayIso() });
  const valid = isIsoDate(range.from) && isIsoDate(range.to) && range.from <= range.to;
  const query = useModuleQuery(['procurement', 'suppliers', range], (signal) => getSupplierScores(range, signal), valid);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        {ENDS.map((end) => (
          <FormField key={end} label={t(`procurement:supplier.${end}`)}>
            <Input type="date" value={range[end]} onChange={(e) => setRange((p) => ({ ...p, [end]: e.target.value }))} />
          </FormField>
        ))}
      </div>
      {query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('procurement:tab.suppliers')} />
      ) : (
        <PlainTable<SupplierScoreRow>
          tableId="procurement.suppliers"
          rows={query.data?.data ?? []}
          loading={query.isLoading}
          getRowId={(r) => r.supplier.id}
          emptyTitle={t('procurement:supplier.empty')}
          columns={[
            col('supplier', t('procurement:field.supplier'), (r) => r.supplier.name, { mobile: 'title' }),
            col('receipts', t('procurement:supplier.receipts'), (r) => r.receipts, { kind: 'number' }),
            col('onTime', t('procurement:supplier.onTime'), (r) => (r.onTimePercent === null ? t('procurement:supplier.noDate') : `${r.onTimePercent}%`), { kind: 'number' }),
            col('rejected', t('procurement:supplier.rejected'), (r) => `${r.rejectedPercent}%`, { kind: 'number' }),
          ]}
        />
      )}
    </div>
  );
}
