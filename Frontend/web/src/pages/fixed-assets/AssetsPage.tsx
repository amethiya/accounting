import type { AssetListQuery, AssetView } from '@books/shared';
import { Layers, Plus, Receipt, TrendingDown, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { AssetForm } from './AssetForm.js';
import { createAsset, getAssetSummary, listAssetCategories, listAssets } from '../../shared/api/fixed-assets.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useAssetsTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, Button, Can, Drawer, FilterBar, RecordTable, SegmentedControl, StatCard, StatusChip, col, toast } from '../../shared/ui/index.js';

/** `/fixed-assets/register`: every asset with its cost, depreciation so far and value now. */
export function AssetsPage() {
  const { t } = useAssetsTranslation();
  const navigate = useNavigate();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show'] });
  const status = (list.filters.show ?? 'active') as AssetListQuery['status'];
  const [adding, setAdding] = useState(false);
  const summary = useModuleQuery(['assets', 'summary'], getAssetSummary);
  const categories = useModuleQuery(['assets', 'categories'], listAssetCategories);
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, status };
  const query = useModuleQuery(['assets', 'list', params], (signal) => listAssets(params, signal));
  const create = useModuleMutation(createAsset);
  const noCategory = categories.data?.data.length === 0;
  const s = summary.data;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard tone="primary" icon={Layers} label={t('assets:summary.count')} value={String(s?.activeCount ?? 0)} loading={summary.isLoading} />
        <StatCard tone="warning" icon={Receipt} label={t('assets:summary.cost')} value={formatMoney(s?.cost ?? '0')} loading={summary.isLoading} />
        <StatCard tone="warning" icon={TrendingDown}
          label={t('assets:summary.accumulated')}
          value={formatMoney(s?.accumulated ?? '0')}
          loading={summary.isLoading}
          description={s?.lastRunTo ? t('assets:summary.lastRun', { date: formatDate(s.lastRunTo) }) : t('assets:summary.neverRun')}
        />
        <StatCard tone="success" icon={Wallet} label={t('assets:summary.book')} value={formatMoney(s?.bookValue ?? '0')} loading={summary.isLoading} />
      </div>
      <FilterBar
        search={{ value: list.searchInput, onChange: list.setSearchInput, placeholder: t('assets:list.search') }}
        actions={
          <Can permission="fixedassets.create">
            <Button type="button" onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('assets:list.new')}
            </Button>
          </Can>
        }
      >
        <SegmentedControl
          aria-label={t('assets:field.status')}
          options={(['active', 'disposed', 'all'] as const).map((v) => ({ value: v, label: t(`assets:status.${v}`) }))}
          value={status}
          onValueChange={(v) => list.setFilter('show', v === 'active' ? null : v)}
        />
      </FilterBar>
      <RecordTable<AssetView>
        tableId="assets.register"
        query={query}
        list={list}
        what={t('assets:what')}
        emptyTitle={t('assets:list.emptyTitle')}
        emptyBody={t('assets:list.emptyBody')}
        onRowClick={(row) => navigate(`/fixed-assets/register/${row.id}`)}
        columns={[
          col('name', t('assets:field.name'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
          col('code', t('assets:field.code'), (r) => r.code, { mobile: 'subtitle' }),
          col('category', t('assets:field.category'), (r) => r.category.name),
          col('used', t('assets:field.putToUseDate'), (r) => formatDate(r.putToUseDate), { kind: 'date' }),
          col('cost', t('assets:field.cost'), (r) => formatMoney(r.cost), { kind: 'money' }),
          col('accumulated', t('assets:field.accumulated'), (r) => formatMoney(r.accumulated), { kind: 'money' }),
          col('book', t('assets:field.bookValue'), (r) => formatMoney(r.bookValue), { kind: 'money' }),
          col('status', t('assets:field.status'), (r) => <StatusChip tone={r.status === 'active' ? 'success' : 'neutral'}>{t(`assets:status.${r.status}`)}</StatusChip>, { kind: 'status' }),
        ]}
      />
      <Drawer open={adding} onOpenChange={setAdding} size="lg" title={t('assets:list.new')}>
        {noCategory ? (
          <div className="flex flex-col items-start gap-4">
            <Alert tone="info" title={t('assets:list.needCategory')} />
            <Button asChild>
              <Link to="/fixed-assets/categories">{t('assets:list.openCategories')}</Link>
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <Alert tone="info" title={t('assets:list.costNote')} />
            <AssetForm
              categories={categories.data?.data ?? []}
              onCancel={() => setAdding(false)}
              onSubmit={async (body) => {
                const created = await create.mutateAsync(body);
                toast({ tone: 'success', title: t('common:record.saved') });
                navigate(`/fixed-assets/register/${created.id}`);
              }}
            />
          </div>
        )}
      </Drawer>
    </div>
  );
}
