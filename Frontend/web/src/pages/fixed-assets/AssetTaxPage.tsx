import { taxOpeningBody } from '@books/shared';
import type { TaxBlockRow } from '@books/shared';
import { useState } from 'react';

import { getTaxBlocks, setTaxOpening } from '../../shared/api/fixed-assets.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useAssetsTranslation } from '../../shared/i18n/index.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, Button, Can, Drawer, PlainTable, RecordForm, Select, col, toast } from '../../shared/ui/index.js';

const YEARS_BACK = 6;

/** The same day of the year, `n` years earlier. */
const yearsBefore = (iso: string, n: number): string => `${Number(iso.slice(0, 4)) - n}${iso.slice(4)}`;

/** `/fixed-assets/income-tax`: the block-wise income-tax working of one year. Calculation only. */
export function AssetTaxPage() {
  const { t } = useAssetsTranslation();
  const [year, setYear] = useState<string | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const current = useModuleQuery(['assets', 'tax', 'current'], (signal) => getTaxBlocks(undefined, signal));
  const query = useModuleQuery(['assets', 'tax', year ?? 'current'], (signal) => getTaxBlocks(year, signal));
  const save = useModuleMutation(setTaxOpening);
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('assets:tab.tax')} />;
  const start = current.data?.fyStart;
  const label = (iso: string) => `${iso.slice(0, 4)}-${String((Number(iso.slice(0, 4)) + 1) % 100).padStart(2, '0')}`;
  const years = start ? Array.from({ length: YEARS_BACK }, (_, i) => yearsBefore(start, i)) : [];
  const report = query.data;

  return (
    <div className="flex flex-col gap-4">
      <Alert tone="info" title={t('assets:tax.intro')} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Select aria-label={t('assets:tax.year')} className="w-40" options={years.map((y) => ({ value: y, label: label(y) }))} value={report?.fyStart ?? ''} onValueChange={setYear} />
        <Can permission="fixedassets.edit">
          <Button variant="secondary" onClick={() => setEditing(true)}>
            {t('assets:tax.setOpening')}
          </Button>
        </Can>
      </div>
      <PlainTable<TaxBlockRow>
        tableId="assets.tax"
        rows={report?.rows ?? []}
        loading={query.isLoading}
        getRowId={(r) => r.rate}
        emptyTitle={t('assets:tax.empty')}
        emptyBody={t('assets:tax.emptyBody')}
        totals={report && report.rows.length > 0 ? { label: t('assets:tax.total'), cells: { depreciation: formatMoney(report.totalDepreciation) } } : undefined}
        columns={[
          col('rate', t('assets:tax.rate'), (r) => `${r.rate}%`, { mobile: 'title' }),
          col('opening', t('assets:tax.opening'), (r) => formatMoney(r.opening), { kind: 'money' }),
          col('full', t('assets:tax.additionsFull'), (r) => formatMoney(r.additionsFull), { kind: 'money' }),
          col('half', t('assets:tax.additionsHalf'), (r) => formatMoney(r.additionsHalf), { kind: 'money' }),
          col('sales', t('assets:tax.sales'), (r) => formatMoney(r.saleProceeds), { kind: 'money' }),
          col('depreciation', t('assets:tax.depreciation'), (r) => formatMoney(r.depreciation), { kind: 'money' }),
          col('closing', t('assets:tax.closing'), (r) => formatMoney(r.closing), { kind: 'money' }),
          col('excess', t('assets:tax.excess'), (r) => formatMoney(r.excess), { kind: 'money' }),
        ]}
      />
      <Drawer open={editing} onOpenChange={setEditing} size="sm" title={t('assets:tax.setOpening')} description={t('assets:tax.openingHint')}>
        <RecordForm
          columns={1}
          schema={taxOpeningBody}
          initial={{ fyStart: report?.fyStart ?? '', rate: '', opening: '' }}
          onCancel={() => setEditing(false)}
          onSubmit={async (body) => {
            await save.mutateAsync(body);
            toast({ tone: 'success', title: t('common:record.saved') });
            setEditing(false);
          }}
          fields={[
            { name: 'fyStart', label: t('assets:tax.year'), kind: 'select', required: true, options: years.map((y) => ({ value: y, label: label(y) })) },
            { name: 'rate', label: t('assets:field.taxRate'), kind: 'text', required: true, maxLength: 8 },
            { name: 'opening', label: t('assets:tax.opening'), kind: 'money', required: true },
          ]}
        />
      </Drawer>
    </div>
  );
}
