import { assetCategoryBody } from '@books/shared';
import type { AssetCategoryBody, AssetCategoryView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { LedgerCombobox } from '../../entities/ledger/index.js';
import type { LedgerOption } from '../../entities/ledger/index.js';
import { createAssetCategory, listAssetCategories, listAssetTemplates, updateAssetCategory } from '../../shared/api/fixed-assets.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAssetsTranslation } from '../../shared/i18n/index.js';
import { blankToNull } from '../../shared/lib/blank-to-null.js';
import { ApiErrorState, Button, Can, Drawer, PlainTable, Form, col, toast } from '../../shared/ui/index.js';

/** `/fixed-assets/categories`: groups of similar assets with their life, method and rates. */
export function AssetCategoriesPage() {
  const { t, i18n } = useAssetsTranslation();
  const canEdit = usePermission('fixedassets.edit');
  const [open, setOpen] = useState<AssetCategoryView | 'new' | null>(null);
  const query = useModuleQuery(['assets', 'categories'], listAssetCategories);
  const templates = useModuleQuery(['assets', 'templates'], listAssetTemplates, open === 'new');
  const save = useModuleMutation((body: AssetCategoryBody) => {
    if (open === null || open === 'new') return createAssetCategory(body);
    const { assetLedgerId: _fixed, ...rest } = body;
    return updateAssetCategory(open.id, { ...rest, version: open.version });
  });
  const current = open === 'new' || open === null ? undefined : open;

  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('assets:category.what')} />;
  return (
    <div className="flex flex-col gap-4">
      <Can permission="fixedassets.create">
        <Button className="self-end" onClick={() => setOpen('new')}>
          <Plus aria-hidden="true" className="h-4 w-4" />
          {t('assets:category.new')}
        </Button>
      </Can>
      <PlainTable<AssetCategoryView>
        tableId="assets.categories"
        rows={query.data?.data ?? []}
        loading={query.isLoading}
        emptyTitle={t('assets:category.emptyTitle')}
        emptyBody={t('assets:category.emptyBody')}
        {...(canEdit ? { onRowClick: setOpen } : {})}
        columns={[
          col('name', t('assets:field.name'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
          col('method', t('assets:field.method'), (r) => t(`assets:method.${r.method}`), { mobile: 'subtitle' }),
          col('life', t('assets:category.life'), (r) => t('assets:category.years', { count: Number(r.lifeYears) }), { kind: 'number' }),
          col('residual', t('assets:field.residualPercent'), (r) => r.residualPercent, { kind: 'number' }),
          col('tax', t('assets:field.taxRate'), (r) => r.taxRate ?? '—', { kind: 'number' }),
          col('ledger', t('assets:field.assetLedger'), (r) => r.assetLedger.name),
          col('count', t('assets:category.count'), (r) => String(r.assetCount), { kind: 'number' }),
        ]}
      />
      <Drawer open={open !== null} onOpenChange={(o) => (o ? undefined : setOpen(null))} title={t(open === 'new' ? 'assets:category.new' : 'assets:category.edit')}>
        <Form
          key={current?.id ?? 'new'}
          schema={assetCategoryBody}
          initialValues={{
            template: '',
            name: current?.name ?? '',
            method: (current?.method ?? 'slm') as string,
            lifeYears: current?.lifeYears ?? '',
            residualPercent: current?.residualPercent ?? '5',
            wdvRate: current?.wdvRate ?? '',
            taxRate: current?.taxRate ?? '',
            assetLedgerId: null as LedgerOption | null,
          }}
          toBody={({ template: _template, assetLedgerId, ...v }) => ({ ...blankToNull(v), assetLedgerId: assetLedgerId?.id ?? null })}
          derive={(patch) => {
            const picked = templates.data?.data.find((x) => x.key === patch.template);
            if (!picked) return patch;
            return { ...patch, name: i18n.language === 'hi' ? picked.nameHi : picked.nameEn, lifeYears: picked.lifeYears, residualPercent: picked.residualPercent, taxRate: picked.taxRate };
          }}
          onCancel={() => setOpen(null)}
          onSubmit={async (body) => {
            await save.mutateAsync(body);
            toast({ tone: 'success', title: t('common:record.saved') });
            setOpen(null);
          }}
          fields={[
            {
              name: 'template',
              label: t('assets:category.template'),
              type: 'select',
              wide: true,
              hint: t('assets:hint.template'),
              show: () => open === 'new',
              options: (templates.data?.data ?? []).map((x) => ({ value: x.key, label: i18n.language === 'hi' ? x.nameHi : x.nameEn })),
            },
            { name: 'name', label: t('assets:field.name'), type: 'text', required: true, validation: { maxLength: 120 } },
            { name: 'method', label: t('assets:field.method'), type: 'select', required: true, options: [{ value: 'slm', label: t('assets:method.slm') }, { value: 'wdv', label: t('assets:method.wdv') }] },
            { name: 'lifeYears', label: t('assets:field.lifeYears'), type: 'text', required: true, validation: { maxLength: 6 } },
            { name: 'residualPercent', label: t('assets:field.residualPercent'), type: 'percent', required: true, validation: { maxLength: 8 } },
            { name: 'wdvRate', label: t('assets:field.wdvRate'), type: 'text', validation: { maxLength: 8 }, hint: t('assets:hint.wdvRate'), show: (v) => v.method === 'wdv' },
            { name: 'taxRate', label: t('assets:field.taxRate'), type: 'percent', validation: { maxLength: 8 }, hint: t('assets:hint.taxRate') },
            {
              name: 'assetLedgerId',
              label: t('assets:field.assetLedger'),
              type: 'custom',
              hint: t('assets:hint.assetLedger'),
              show: () => open === 'new',
              render: ({ value, onChange }) => <LedgerCombobox value={value as LedgerOption | null} onChange={onChange} clearable />,
            },
          ]}
        />
      </Drawer>
    </div>
  );
}
