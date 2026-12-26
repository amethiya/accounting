import type { YardPartyList } from '@books/shared';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { SideSwitch } from './SideSwitch.js';
import { listYardParties } from '../../shared/api/market-yard.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useMarketYardTranslation } from '../../shared/i18n/index.js';
import { absMoney, formatDrCr, formatMoney } from '../../shared/lib/money.js';
import { ApiErrorState, Button, Can, PlainTable, col } from '../../shared/ui/index.js';

type Row = YardPartyList['data'][number];

/** `/market-yard/to-bill`: buyers and sellers with sales that are not on a bill yet, and their account balance. */
export function YardToBillPage() {
  const { t } = useMarketYardTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const side = params.get('side') === 'seller' ? 'seller' : 'buyer';
  const query = useModuleQuery(['market-yard', 'parties', side], (signal) => listYardParties(side, signal));
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('marketYard:toBill.what')} />;
  return (
    <div className="flex flex-col gap-4">
      <SideSwitch value={side} onChange={(s) => setParams(s === 'buyer' ? {} : { side: s })} />
      <PlainTable<Row>
        tableId="market-yard.to-bill"
        rows={query.data?.data ?? []}
        loading={query.isLoading}
        getRowId={(r) => r.party.id}
        emptyTitle={t('marketYard:toBill.empty')}
        columns={[
          col('party', t('marketYard:field.party'), (r) => <span className="font-medium">{r.party.name}</span>, { mobile: 'title' }),
          col('count', t('marketYard:toBill.count'), (r) => String(r.unbilledCount), { kind: 'number' }),
          col('amount', t('marketYard:toBill.amount'), (r) => formatMoney(r.unbilledAmount), { kind: 'money' }),
          col('balance', t('marketYard:toBill.balance'), (r) => formatDrCr(absMoney(r.balance), r.balance.startsWith('-') ? 'cr' : 'dr'), { kind: 'money' }),
          col('actions', t('common:record.actions'), (r) =>
            r.unbilledCount > 0 ? (
              <Can permission="sales.approve">
                <Button size="sm" onClick={() => navigate(`/market-yard/to-bill/${side}/${r.party.id}`)}>
                  {t('marketYard:toBill.make')}
                </Button>
              </Can>
            ) : null,
          ),
        ]}
      />
      <p className="text-sm text-text-muted">{t('marketYard:toBill.balanceHint')}</p>
    </div>
  );
}
