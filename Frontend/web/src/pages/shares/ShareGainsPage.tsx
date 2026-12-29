import type { ShareGainRow, ShareGains } from '@books/shared';
import { useState } from 'react';

import { getShareGains } from '../../shared/api/shares.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useSharesTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { yearOptions } from '../../shared/lib/financial-years.js';
import { formatMoney, formatQuantity } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, CardSkeleton, DescriptionList, PlainTable, SectionCard, Select, StatusChip, col } from '../../shared/ui/index.js';

const TOTALS = ['short', 'long', 'trading', 'intraday', 'dividend', 'tds', 'stt'] as const satisfies readonly (keyof ShareGains['totals'])[];

/** `/shares/gains`: profit on every sale of one financial year, matched to the oldest purchase. */
export function ShareGainsPage() {
  const { t } = useSharesTranslation();
  const [year, setYear] = useState<string | undefined>(undefined);
  const current = useModuleQuery(['shares', 'gains', 'current'], (signal) => getShareGains(undefined, signal));
  const query = useModuleQuery(['shares', 'gains', year ?? 'current'], (signal) => getShareGains(year, signal));
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('shares:tab.gains')} />;
  const report = query.data;
  return (
    <div className="flex flex-col gap-4">
      <Select aria-label={t('shares:gains.year')} className="w-40" options={yearOptions(current.data?.fyStart)} value={report?.fyStart ?? ''} onValueChange={setYear} />
      {report ? (
        <SectionCard title={t('shares:tab.gains')} description={t('shares:gains.taxNote')}>
          <DescriptionList items={TOTALS.map((k) => ({ label: t(`shares:gains.${k}`), value: formatMoney(report.totals[k]) }))} />
        </SectionCard>
      ) : (
        <CardSkeleton className="h-40" />
      )}
      {report?.rows.some((r) => r.grandfathered) ? <Alert tone="warning" title={t('shares:gains.oldNote')} /> : null}
      <PlainTable<ShareGainRow>
        tableId="shares.gains"
        rows={report?.rows ?? []}
        loading={query.isLoading}
        emptyTitle={t('shares:gains.empty')}
        columns={[
          col('scrip', t('shares:field.scrip'), (r) => <span className="font-medium">{r.scrip.name}</span>, { mobile: 'title' }),
          col('code', t('shares:field.code'), (r) => r.code),
          col('bought', t('shares:holdings.boughtOn'), (r) => formatDate(r.boughtOn), { kind: 'date' }),
          col('sold', t('shares:gains.soldOn'), (r) => formatDate(r.soldOn), { kind: 'date' }),
          col('quantity', t('shares:field.quantity'), (r) => formatQuantity(r.quantity), { kind: 'number' }),
          col('proceeds', t('shares:gains.proceeds'), (r) => formatMoney(r.proceeds), { kind: 'money' }),
          col('cost', t('shares:field.cost'), (r) => formatMoney(r.cost), { kind: 'money' }),
          col('gain', t('shares:field.gain'), (r) => formatMoney(r.gain), { kind: 'money' }),
          col('term', t('shares:gains.term'), (r) => (
            <span className="flex flex-wrap items-center gap-1">
              {r.portfolio === 'trading' ? t('shares:portfolio.trading') : t(`shares:term.${r.term}`)}
              {r.grandfathered ? <StatusChip tone="warning">{t('shares:gains.old')}</StatusChip> : null}
            </span>
          ), { mobile: 'subtitle' }),
        ]}
      />
    </div>
  );
}
