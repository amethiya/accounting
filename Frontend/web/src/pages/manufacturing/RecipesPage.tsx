import type { RecipeView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { RecipeForm } from './RecipeForm.js';
import { createRecipe, listRecipes } from '../../shared/api/manufacturing.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useManufacturingTranslation } from '../../shared/i18n/index.js';
import { formatMoney, formatQuantity } from '../../shared/lib/money.js';
import { Button, Can, Drawer, FilterBar, RecordTable, StatusChip, col, toast } from '../../shared/ui/index.js';

/** `/manufacturing/recipes`. */
export function RecipesPage() {
  const { t } = useManufacturingTranslation();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: [] });
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined };
  const query = useModuleQuery(['manufacturing', 'recipes', params], (signal) => listRecipes(params, signal));
  const create = useModuleMutation(createRecipe);
  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        search={{ value: list.searchInput, onChange: list.setSearchInput, placeholder: t('manufacturing:recipe.search') }}
        actions={
          <Can permission="manufacturing.create">
            <Button onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('manufacturing:recipe.new')}
            </Button>
          </Can>
        }
      />
      <RecordTable<RecipeView>
        tableId="manufacturing.recipes"
        query={query}
        list={list}
        what={t('manufacturing:tab.recipes')}
        emptyTitle={t('manufacturing:recipe.emptyTitle')}
        emptyBody={t('manufacturing:recipe.emptyBody')}
        onRowClick={(r) => navigate(`/manufacturing/recipes/${r.id}`)}
        columns={[
          col('item', t('manufacturing:field.item'), (r) => <span className="font-medium">{r.item.name}</span>, { mobile: 'title' }),
          col('makes', t('manufacturing:field.makes'), (r) => `${formatQuantity(r.makes)} ${r.unit}`, { kind: 'number' }),
          col('materials', t('manufacturing:field.materials'), (r) => r.materials, { kind: 'number' }),
          col('unitCost', t('manufacturing:field.unitCost'), (r) => (r.unitCost === null ? '—' : formatMoney(r.unitCost)), { kind: 'money' }),
          col('status', t('manufacturing:field.status'), (r) => <StatusChip tone={r.active ? 'success' : 'neutral'}>{t(r.active ? 'manufacturing:field.active' : 'manufacturing:recipe.inactive')}</StatusChip>, { kind: 'status' }),
        ]}
      />
      <Drawer open={adding} onOpenChange={setAdding} size="lg" title={t('manufacturing:recipe.new')}>
        <RecipeForm
          onCancel={() => setAdding(false)}
          onSubmit={async (body) => {
            const made = await create.mutateAsync(body);
            toast({ tone: 'success', title: t('common:record.saved') });
            navigate(`/manufacturing/recipes/${made.id}`);
          }}
        />
      </Drawer>
    </div>
  );
}
