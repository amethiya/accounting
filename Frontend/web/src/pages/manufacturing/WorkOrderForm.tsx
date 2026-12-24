import { workOrderBody } from '@books/shared';
import type { WorkOrderBody, WorkOrderDetail } from '@books/shared';
import { useState } from 'react';

import { useGodownOptions } from '../../entities/godown/index.js';
import { listRecipes } from '../../shared/api/manufacturing.js';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useManufacturingTranslation } from '../../shared/i18n/index.js';
import { blankToNull } from '../../shared/lib/blank-to-null.js';
import { Combobox, Form } from '../../shared/ui/index.js';

interface RecipeOption {
  id: string;
  name: string;
}
const MAIN = 'main';

function RecipePicker({ value, onChange, ...aria }: { value: RecipeOption | null; onChange: (next: RecipeOption | null) => void; id?: string }) {
  const { t } = useManufacturingTranslation();
  const [text, setText] = useState('');
  const search = useDebouncedValue(text.trim(), 220);
  const query = useModuleQuery(['manufacturing', 'recipe-picker', search], (signal) => listRecipes({ page: 1, pageSize: 30, search: search || undefined }, signal));
  const found = (query.data?.data ?? []).filter((r) => r.active).map((r): RecipeOption => ({ id: r.id, name: r.item.name }));
  const options = value && !found.some((r) => r.id === value.id) ? [value, ...found] : found;
  return (
    <Combobox
      {...aria}
      options={options.map((r) => ({ value: r.id, label: r.name }))}
      value={value?.id ?? null}
      onValueChange={(next) => onChange(options.find((r) => r.id === next) ?? null)}
      onSearchChange={setText}
      placeholder={t('manufacturing:order.pickRecipe')}
      emptyText={t('common:record.noMatch')}
    />
  );
}

export function WorkOrderForm({ order: w, recipe, onSubmit, onCancel }: { order?: WorkOrderDetail | undefined; recipe?: RecipeOption | undefined; onSubmit: (body: WorkOrderBody) => Promise<unknown>; onCancel: () => void }) {
  const { t } = useManufacturingTranslation();
  const godowns = useGodownOptions();
  const stores = [{ value: MAIN, label: t('manufacturing:order.default') }, ...(godowns.data?.data ?? []).map((g) => ({ value: g.id, label: g.name }))];
  return (
    <Form
      schema={workOrderBody}
      initialValues={{
        recipeId: w ? { id: w.recipeId, name: w.item.name } : (recipe ?? (null as RecipeOption | null)),
        quantity: w?.quantity ?? '',
        dueOn: w?.dueOn ?? '',
        fromGodownId: w?.fromGodownId ?? MAIN,
        toGodownId: w?.toGodownId ?? MAIN,
        notes: w?.notes ?? '',
      }}
      toBody={({ recipeId, fromGodownId, toGodownId, ...v }) => ({ ...blankToNull(v), recipeId: recipeId?.id ?? null, fromGodownId: fromGodownId === MAIN ? null : fromGodownId, toGodownId: toGodownId === MAIN ? null : toGodownId })}
      onSubmit={onSubmit}
      onCancel={onCancel}
      fields={[
        { name: 'recipeId', label: t('manufacturing:field.recipe'), type: 'custom', required: true, wide: true, render: ({ value, onChange }) => <RecipePicker value={value as RecipeOption | null} onChange={onChange} /> },
        { name: 'quantity', label: t('manufacturing:field.quantity'), type: 'quantity', required: true },
        { name: 'dueOn', label: t('manufacturing:field.dueOn'), type: 'date' },
        { name: 'fromGodownId', label: t('manufacturing:field.from'), type: 'select', options: stores, show: () => stores.length > 2 },
        { name: 'toGodownId', label: t('manufacturing:field.to'), type: 'select', options: stores, show: () => stores.length > 2 },
        { name: 'notes', label: t('manufacturing:field.notes'), type: 'textarea', validation: { maxLength: 1000 } },
      ]}
    />
  );
}
