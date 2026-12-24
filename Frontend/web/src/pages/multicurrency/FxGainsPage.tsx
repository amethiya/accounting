import type { FxGains } from '@books/shared';
import { Wallet } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { DateRange } from './DateRange.js';
import { fxMoney, useDateRange } from './fx-helpers.js';
import { Gain } from './fx.js';
import { getFxGains } from '../../shared/api/multicurrency.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useFxTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { ApiErrorState, PlainTable, SectionCard, StatCard, col } from '../../shared/ui/index.js';

/** `/multicurrency/gains`. */
export function FxGainsPage() {
  const { t } = useFxTranslation();
  const navigate = useNavigate();
  const { range, setRange, valid } = useDateRange();
  const query = useModuleQuery(['multicurrency', 'gains', range], (signal) => getFxGains(range, signal), valid);
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('multicurrency:tab.gains')} />;
  const g = query.data;
  return (
    <div className="flex flex-col gap-4">
      <DateRange range={range} onChange={setRange} />
      <div className="max-w-xs">
        <StatCard tone="success" icon={Wallet} label={t('multicurrency:gains.net')} value={formatMoney(g?.net ?? '0')} loading={query.isLoading} />
      </div>
      <SectionCard title={t('multicurrency:gains.byCurrency')}>
        <PlainTable<FxGains['byCurrency'][number]>
          tableId="multicurrency.gains.currency"
          rows={g?.byCurrency ?? []}
          loading={query.isLoading}
          getRowId={(r) => r.currency}
          emptyTitle={t('multicurrency:gains.empty')}
          columns={[
            col('currency', t('multicurrency:field.currency'), (r) => r.currency, { mobile: 'title' }),
            col('received', t('multicurrency:gains.received'), (r) => fxMoney(r.currency, r.received), { kind: 'money' }),
            col('paid', t('multicurrency:gains.paid'), (r) => fxMoney(r.currency, r.paid), { kind: 'money' }),
            col('gain', t('multicurrency:gains.gain'), (r) => formatMoney(r.gain), { kind: 'money' }),
            col('loss', t('multicurrency:gains.loss'), (r) => formatMoney(r.loss), { kind: 'money' }),
            col('net', t('multicurrency:gains.netShort'), (r) => <Gain amount={r.net} />, { kind: 'money' }),
          ]}
        />
      </SectionCard>
      <SectionCard title={t('multicurrency:gains.each')}>
        <PlainTable<FxGains['rows'][number]>
          tableId="multicurrency.gains.rows"
          rows={g?.rows ?? []}
          loading={query.isLoading}
          emptyTitle={t('multicurrency:gains.empty')}
          onRowClick={(r) => navigate(`/multicurrency/documents/${r.documentId}`)}
          columns={[
            col('number', t('multicurrency:field.number'), (r) => r.number, { mobile: 'title' }),
            col('party', t('multicurrency:field.party'), (r) => r.party, { mobile: 'subtitle' }),
            col('date', t('multicurrency:field.date'), (r) => formatDate(r.date), { kind: 'date' }),
            col('amount', t('multicurrency:field.amount'), (r) => fxMoney(r.currency, r.foreignAmount), { kind: 'money' }),
            col('booked', t('multicurrency:field.bookedRate'), (r) => r.bookedRate, { kind: 'number' }),
            col('rate', t('multicurrency:field.dayRate'), (r) => r.rate, { kind: 'number' }),
            col('gain', t('multicurrency:field.gain'), (r) => <Gain amount={r.gain} />, { kind: 'money' }),
          ]}
        />
      </SectionCard>
    </div>
  );
}
