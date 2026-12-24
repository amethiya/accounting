import type { FxExports } from '@books/shared';
import { AlertTriangle, Percent, Receipt } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { DateRange } from './DateRange.js';
import { fxMoney, useDateRange } from './fx-helpers.js';
import { getFxExports } from '../../shared/api/multicurrency.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useFxTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { ApiErrorState, PlainTable, StatCard, col } from '../../shared/ui/index.js';

/** `/multicurrency/exports`. */
export function FxExportsPage() {
  const { t } = useFxTranslation();
  const navigate = useNavigate();
  const { range, setRange, valid } = useDateRange();
  const query = useModuleQuery(['multicurrency', 'exports', range], (signal) => getFxExports(range, signal), valid);
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('multicurrency:tab.exports')} />;
  const e = query.data;
  return (
    <div className="flex flex-col gap-4">
      <DateRange range={range} onChange={setRange} />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard tone="primary" icon={Receipt} label={t('multicurrency:exports.taxable')} value={formatMoney(e?.taxable ?? '0')} loading={query.isLoading} />
        <StatCard tone="info" icon={Percent} label={t('multicurrency:exports.igst')} value={formatMoney(e?.igst ?? '0')} loading={query.isLoading} />
        <StatCard tone="danger" icon={AlertTriangle} label={t('multicurrency:exports.missing')} value={String(e?.missingShipping ?? 0)} loading={query.isLoading} />
      </div>
      <PlainTable<FxExports['rows'][number]>
        tableId="multicurrency.exports"
        rows={e?.rows ?? []}
        loading={query.isLoading}
        emptyTitle={t('multicurrency:exports.empty')}
        onRowClick={(r) => navigate(`/multicurrency/documents/${r.id}`)}
        columns={[
          col('number', t('multicurrency:field.number'), (r) => r.number, { mobile: 'title' }),
          col('party', t('multicurrency:field.party'), (r) => (r.country ? `${r.party}, ${r.country}` : r.party), { mobile: 'subtitle' }),
          col('date', t('multicurrency:field.date'), (r) => formatDate(r.date), { kind: 'date' }),
          col('shipping', t('multicurrency:field.shippingBill'), (r) => r.shippingBillNumber ?? '—'),
          col('shippingDate', t('multicurrency:field.shippingDate'), (r) => (r.shippingBillDate ? formatDate(r.shippingBillDate) : '—'), { kind: 'date' }),
          col('port', t('multicurrency:field.port'), (r) => r.portCode ?? '—'),
          col('lut', t('multicurrency:field.lut'), (r) => r.lutNumber ?? '—'),
          col('total', t('multicurrency:field.total'), (r) => fxMoney(r.currency, r.foreignTotal), { kind: 'money' }),
          col('taxable', t('multicurrency:field.inRupees'), (r) => formatMoney(r.taxable), { kind: 'money' }),
          col('igst', t('multicurrency:doc.igst'), (r) => formatMoney(r.igst), { kind: 'money' }),
        ]}
      />
    </div>
  );
}
