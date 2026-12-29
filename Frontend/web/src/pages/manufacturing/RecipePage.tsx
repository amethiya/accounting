import type { RecipeDetail } from '@books/shared';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { RecipeForm } from './RecipeForm.js';
import { WorkOrderForm } from './WorkOrderForm.js';
import { createWorkOrder, getRecipe, updateRecipe } from '../../shared/api/manufacturing.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useManufacturingTranslation } from '../../shared/i18n/index.js';
import { formatMoney, formatQuantity } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, BackLink, Button, Can, DescriptionList, Drawer, PageSkeleton, PlainTable, SectionCard, StatusChip, col, toast } from '../../shared/ui/index.js';

/** `/manufacturing/recipes/:id`: the materials of one thing and what it should cost. */
export function RecipePage() {
  const { t } = useManufacturingTranslation();
  const navigate = useNavigate();
  const { id = '' } = useParams();
  const query = useModuleQuery(['manufacturing', 'recipe', id], (signal) => getRecipe(id, signal));
  const [panel, setPanel] = useState<'edit' | 'make' | null>(null);
  const close = () => setPanel(null);
  const update = useModuleMutation((body: Parameters<typeof updateRecipe>[1]) => updateRecipe(id, body));
  const make = useModuleMutation(createWorkOrder);
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('manufacturing:tab.recipes')} />;
  const r = query.data;
  if (!r) return <PageSkeleton variant="detail" />;
  const amount = (v: string | null) => (v === null ? '—' : formatMoney(v));
  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/manufacturing/recipes">{t('manufacturing:recipe.back')}</BackLink>
      <SectionCard
        title={r.item.name}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {r.active ? null : <StatusChip tone="neutral">{t('manufacturing:recipe.inactive')}</StatusChip>}
            <Can permission="manufacturing.edit">
              <Button variant="secondary" onClick={() => setPanel('edit')}>
                {t('manufacturing:recipe.edit')}
              </Button>
            </Can>
            {r.active ? (
              <Can permission="manufacturing.create">
                <Button onClick={() => setPanel('make')}>{t('manufacturing:recipe.make')}</Button>
              </Can>
            ) : null}
          </div>
        }
      >
        {r.costMissing ? <Alert tone="warning" title={t('manufacturing:recipe.costMissing')} /> : null}
        <DescriptionList
          items={[
            { label: t('manufacturing:field.makes'), value: `${formatQuantity(r.makes)} ${r.unit}` },
            ...(r.unitCost === null ? [] : [{ label: t('manufacturing:field.unitCost'), value: formatMoney(r.unitCost) }]),
            ...(r.extraCost === null ? [] : [{ label: t('manufacturing:field.extraCost'), value: formatMoney(r.extraCost) }]),
            ...(r.notes ? [{ label: t('manufacturing:field.notes'), value: r.notes }] : []),
          ]}
        />
        <PlainTable<RecipeDetail['lines'][number]>
          tableId="manufacturing.recipe.lines"
          rows={r.lines}
          emptyTitle=""
          columns={[
            col(
              'item',
              t('common:record.item'),
              (l) =>
                l.recipeId ? (
                  <span className="flex flex-wrap items-center gap-2">
                    {l.item.name}
                    <Link className="text-sm text-primary hover:underline" to={`/manufacturing/recipes/${l.recipeId}`}>
                      {t('manufacturing:recipe.madeHere')}
                    </Link>
                  </span>
                ) : (
                  l.item.name
                ),
              { mobile: 'title' },
            ),
            col('quantity', t('common:record.quantity'), (l) => `${formatQuantity(l.quantity)} ${l.unit}`, { kind: 'number' }),
            col('waste', t('manufacturing:field.waste'), (l) => (Number(l.wastePercent) ? l.wastePercent : '—'), { kind: 'number' }),
            col('unitCost', t('manufacturing:field.unitCost'), (l) => amount(l.unitCost), { kind: 'money' }),
            col('cost', t('manufacturing:field.cost'), (l) => amount(l.cost), { kind: 'money' }),
          ]}
        />
      </SectionCard>
      <Drawer open={panel === 'edit'} onOpenChange={(o) => (o ? undefined : close())} size="lg" title={t('manufacturing:recipe.edit')} description={t('manufacturing:recipe.changeNote')}>
        <RecipeForm
          recipe={r}
          onCancel={close}
          onSubmit={async (body) => {
            await update.mutateAsync({ ...body, version: r.version });
            toast({ tone: 'success', title: t('common:record.saved') });
            close();
          }}
        />
      </Drawer>
      <Drawer open={panel === 'make'} onOpenChange={(o) => (o ? undefined : close())} title={t('manufacturing:order.new')}>
        <WorkOrderForm
          recipe={{ id: r.id, name: r.item.name }}
          onCancel={close}
          onSubmit={async (body) => {
            const made = await make.mutateAsync(body);
            navigate(`/manufacturing/orders/${made.id}`);
          }}
        />
      </Drawer>
    </div>
  );
}
