import { BarChart3, CheckCircle2, Clock, Layers, Tags } from 'lucide-react';
import { useMemo } from 'react';

import { computeCoverage } from './coverage.js';
import type { CategoryRow, Coverage } from './coverage.js';
import type { ReferenceRegistry } from '../../features/feature-search/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { DataTable, SectionCard, StatCard } from '../../shared/ui/index.js';
import type { DataTableProps } from '../../shared/ui/index.js';

type Columns<T> = DataTableProps<T>['columns'];
const PORTALS = ['web', 'admin'] as const;

const noSort = () => undefined;

/** Registry coverage (T-4108 D2): every number is computed here from the registry; nothing is invented. */
export function CoverageTab({ registry, language }: { registry: ReferenceRegistry; language: 'en' | 'hi' }) {
  const { t, i18n } = useAppTranslation('featureSearch');
  const nf = useMemo(
    () => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1, minimumFractionDigits: 0 }),
    [i18n.language],
  );

  const coverage = useMemo(
    () =>
      computeCoverage(
        registry.web.entries,
        [...registry.admin.byId.values()],
        { web: registry.web.categories, admin: registry.admin.categories },
        language,
      ),
    [registry, language],
  );

  const categoryColumns: Columns<CategoryRow> = [
    { id: 'area', header: t('coverage.col.area'), accessorKey: 'label', meta: { mobile: 'title' } },
    { id: 'entries', header: t('coverage.col.entries'), accessorKey: 'entries', meta: { kind: 'number' } },
    { id: 'planned', header: t('coverage.col.planned'), accessorKey: 'planned', meta: { kind: 'number' } },
    {
      id: 'average',
      header: t('coverage.col.average'),
      cell: ({ row }) => nf.format(row.original.average),
      meta: { kind: 'number' },
    },
  ];

  const fewestColumns: Columns<Coverage['fewest'][number]> = [
    {
      id: 'feature',
      header: t('coverage.col.feature'),
      cell: ({ row }) => row.original.entry.text[language].title,
      meta: { mobile: 'title' },
    },
    {
      id: 'portal',
      header: t('coverage.col.portal'),
      cell: ({ row }) => t(`coverage.portal.${row.original.entry.portal}`),
    },
    {
      id: 'area',
      header: t('coverage.col.area'),
      cell: ({ row }) => {
        const { entry } = row.original;
        const list = entry.portal === 'web' ? registry.web.categories : registry.admin.categories;
        return list.find((c) => c.id === entry.category)?.label[language] ?? entry.category;
      },
    },
    { id: 'phrases', header: t('coverage.col.phrases'), cell: ({ row }) => row.original.phrases, meta: { kind: 'number' } },
  ];

  const plannedColumns: Columns<Coverage['comingSoon'][number]> = [
    {
      id: 'feature',
      header: t('coverage.col.feature'),
      cell: ({ row }) => row.original.text[language].title,
      meta: { mobile: 'title' },
    },
    { id: 'portal', header: t('coverage.col.portal'), cell: ({ row }) => t(`coverage.portal.${row.original.portal}`) },
    {
      id: 'reportKey',
      header: t('coverage.col.reportKey'),
      cell: ({ row }) =>
        row.original.reportKey ? (
          <code className="font-mono text-xs">{row.original.reportKey}</code>
        ) : (
          <span className="text-text-muted">{t('coverage.col.none')}</span>
        ),
    },
    {
      id: 'interim',
      header: t('coverage.col.interim'),
      cell: ({ row }) => {
        const interim = row.original.interimFeatureId ? registry.web.byId.get(row.original.interimFeatureId) : undefined;
        return interim ? interim.text[language].title : <span className="text-text-muted">{t('coverage.col.none')}</span>;
      },
    },
  ];

  const empty = (message: string) => <p className="p-4 text-sm text-text-muted">{message}</p>;

  return (
    <div className="flex flex-col gap-6">
      <section aria-label={t('coverage.statsLabel')} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard tone="primary"
          label={t('coverage.entries.label')}
          value={nf.format(coverage.total)}
          icon={Layers}
          description={t('coverage.entries.description', { web: coverage.web, admin: coverage.admin })}
        />
        <StatCard tone="success"
          label={t('coverage.available.label')}
          value={nf.format(coverage.available)}
          icon={CheckCircle2}
          description={t('coverage.available.description')}
        />
        <StatCard tone="warning"
          label={t('coverage.planned.label')}
          value={nf.format(coverage.planned)}
          icon={Clock}
          description={t('coverage.planned.description')}
        />
        <StatCard tone="info"
          label={t('coverage.phrases.label')}
          value={nf.format(coverage.phrases)}
          icon={Tags}
          description={t('coverage.phrases.description')}
        />
        <StatCard tone="primary"
          label={t('coverage.average.label')}
          value={nf.format(coverage.average)}
          icon={BarChart3}
          description={t('coverage.average.description')}
        />
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {PORTALS.map((portal) => (
          <SectionCard key={portal} title={t(`coverage.categoryTable.${portal}`)} bodyClassName="p-0">
            <DataTable
              columns={categoryColumns}
              data={coverage.byPortal[portal]}
              getRowId={(row) => `${portal}-${row.id}`}
              sort={null}
              onSortChange={noSort}
              maxHeight="none"
              emptyState={empty(t('coverage.emptyTable'))}
            />
          </SectionCard>
        ))}
      </div>

      <SectionCard title={t('coverage.fewest.title')} description={t('coverage.fewest.description')} bodyClassName="p-0">
        <DataTable
          columns={fewestColumns}
          data={coverage.fewest}
          getRowId={(row) => row.entry.id}
          sort={null}
          onSortChange={noSort}
          maxHeight="none"
          emptyState={empty(t('coverage.emptyTable'))}
        />
      </SectionCard>

      <SectionCard title={t('coverage.comingSoon.title')} description={t('coverage.comingSoon.description')} bodyClassName="p-0">
        <DataTable
          columns={plannedColumns}
          data={coverage.comingSoon}
          getRowId={(row) => row.id}
          sort={null}
          onSortChange={noSort}
          maxHeight="none"
          emptyState={empty(t('coverage.comingSoon.empty'))}
        />
      </SectionCard>
    </div>
  );
}
