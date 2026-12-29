import type { AiUsageView } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { ChartNoAxesColumn } from 'lucide-react';

import { AI_USAGE_KEY } from './keys.js';
import { getAiUsage } from '../../../shared/api/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { formatCount } from '../../../shared/lib/retention-format.js';
import { CardSkeleton, DataTable, EmptyState, SectionCard, StatCard } from '../../../shared/ui/index.js';
import type { DataTableProps } from '../../../shared/ui/index.js';
import { LoadFailed } from '../../../widgets/customer-tables/index.js';

type FeatureRow = AiUsageView['features'][number];
type CompanyRow = AiUsageView['companies'][number];

/** What AI cost this month, for each kind of help and for the customers that cost most. */
export function AiUsage() {
  const { t, i18n } = useAppTranslation('ai');
  const usage = useQuery({ queryKey: AI_USAGE_KEY, queryFn: ({ signal }) => getAiUsage(signal), retry: false });
  if (usage.isError) return <LoadFailed query={usage} />;
  if (!usage.data) return <CardSkeleton className="h-64" />;
  const data = usage.data;
  const n = (value: number) => formatCount(value, i18n.language);

  const features: DataTableProps<FeatureRow>['columns'] = [
    { id: 'feature', header: t('usage.feature'), meta: { mobile: 'title' }, cell: ({ row }) => t(`feature.${row.original.feature}`) },
    { id: 'asked', header: t('usage.asked'), cell: ({ row }) => n(row.original.asked), meta: { kind: 'number' } },
    { id: 'failed', header: t('usage.failed'), cell: ({ row }) => n(row.original.failed), meta: { kind: 'number' } },
    { id: 'accepted', header: t('usage.accepted'), cell: ({ row }) => n(row.original.accepted), meta: { kind: 'number' } },
    { id: 'cost', header: t('usage.cost'), cell: ({ row }) => formatMoney(row.original.cost), meta: { kind: 'money' } },
  ];
  const companies: DataTableProps<CompanyRow>['columns'] = [
    { id: 'name', header: t('usage.customer'), meta: { mobile: 'title' }, cell: ({ row }) => row.original.name },
    { id: 'asked', header: t('usage.asked'), cell: ({ row }) => n(row.original.asked), meta: { kind: 'number' } },
    { id: 'cost', header: t('usage.cost'), cell: ({ row }) => formatMoney(row.original.cost), meta: { kind: 'money' } },
  ];

  return (
    <SectionCard title={t('usage.title')} description={t('usage.description')}>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <StatCard label={t('usage.spent')} value={formatMoney(data.spent)} description={t('usage.ofLimit', { limit: formatMoney(data.limit) })} />
          <StatCard label={t('usage.asked')} value={n(data.asked)} description={t('usage.failedCount', { count: data.failed })} />
          <StatCard label={t('usage.agreed')} value={n(data.companiesAgreed)} description={t('usage.agreedHint')} />
        </div>
        {data.features.length === 0 ? (
          <EmptyState variant="inline" icon={ChartNoAxesColumn} title={t('usage.empty')} />
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <DataTable columns={features} data={data.features} getRowId={(r) => r.feature} aria-label={t('usage.byFeature')} />
            {data.companies.length > 0 ? <DataTable columns={companies} data={data.companies} getRowId={(r) => r.id} aria-label={t('usage.byCustomer')} /> : null}
          </div>
        )}
      </div>
    </SectionCard>
  );
}
