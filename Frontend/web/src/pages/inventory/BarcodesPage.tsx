import { priceWithGst } from '@books/shared';
import type { ItemResponse, TaxRateResponse } from '@books/shared';
import { useMemo, useState } from 'react';

import { ScaleLabelSettings } from './ScaleLabelSettings.js';
import { LABEL_PAPERS, LabelSheets, fitsWidth, labelPages } from '../../entities/barcode/index.js';
import type { Label } from '../../entities/barcode/index.js';
import { ItemPicker } from '../../entities/item/index.js';
import { itemGroupOptions, useItemGroups } from '../../entities/item-group/index.js';
import { useAllTaxRates } from '../../entities/tax-rate/index.js';
import { ScanBox } from '../../features/scan-barcode/index.js';
import { giveBarcodeNumbers } from '../../shared/api/barcodes.js';
import { fetchAllMasterPages, getMaster } from '../../shared/api/masters.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation } from '../../shared/hooks/useModuleData.js';
import { translateApiError, useInventoryTranslation } from '../../shared/i18n/index.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, Button, Can, Checkbox, EmptyState, FormField, Input, PrintButton, SectionCard, SegmentedControl, Select, toast } from '../../shared/ui/index.js';

interface Row {
  key: string;
  item: ItemResponse;
  /** The box of the second unit rather than one piece. */
  box: boolean;
  copies: string;
}

/** Enough for a day's goods; more would make the browser slow. */
const MOST_LABELS = 2000;
const rowOf = (item: ItemResponse, box = false): Row => ({ key: `${item.id}${box ? '-box' : ''}`, item, box, copies: '1' });
const codeOf = (row: Row): string | null => (row.box ? row.item.altBarcode : row.item.barcode);
const countOf = (text: string): number => (/^\d{1,4}$/.test(text.trim()) ? Number(text) : 0);

function priceOf(row: Row, rates: readonly TaxRateResponse[]): string | null {
  if (!row.item.saleRate || !/[1-9]/.test(row.item.saleRate)) return null;
  const price = priceWithGst({ saleRate: row.item.saleRate }, rates.find((r) => r.id === row.item.taxRateId));
  return formatMoney((row.box ? price.times(row.item.altUnitFactor ?? 1) : price).toFixed(2));
}

/** Choosing the goods, how many labels of each and the paper, with the first page shown as it will print. */
function PrintLabels() {
  const { t } = useInventoryTranslation();
  const { taxRates } = useAllTaxRates();
  const groups = useItemGroups();
  const groupOptions = [...itemGroupOptions(groups, 'group'), ...itemGroupOptions(groups, 'category')];
  const [rows, setRows] = useState<Row[]>([]);
  const [paperId, setPaperId] = useState(LABEL_PAPERS[0]!.id);
  const [skip, setSkip] = useState('0');
  const [showPrice, setShowPrice] = useState(true);
  const [top, setTop] = useState('');
  const [error, setError] = useState<string | null>(null);
  const give = useModuleMutation(giveBarcodeNumbers);
  const paper = LABEL_PAPERS.find((p) => p.id === paperId) ?? LABEL_PAPERS[0]!;

  const add = (more: Row[]) => setRows((prev) => [...prev, ...more.filter((m) => !prev.some((r) => r.key === m.key))]);
  const change = (key: string, patch: Partial<Row>) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  /** Anything that asks the server, with its refusal shown above the list. */
  const attempt = async (work: () => Promise<void>) => {
    setError(null);
    try {
      await work();
    } catch (failure) {
      setError(translateApiError(failure));
    }
  };

  const missing = rows.filter((r) => !r.box && !r.item.barcode);
  const total = rows.reduce((sum, r) => sum + (codeOf(r) ? countOf(r.copies) : 0), 0);
  const tight = rows.filter((r) => codeOf(r) && !fitsWidth(codeOf(r)!, paper.width - 3));
  const pages = useMemo(() => {
    const labels = rows.flatMap((r): Label[] => {
      const code = codeOf(r);
      if (!code) return [];
      const label = { name: r.box ? `${r.item.name} (${r.item.altUnit})` : r.item.name, code, price: showPrice ? priceOf(r, taxRates) : null, top: top.trim() || null };
      return Array.from({ length: countOf(r.copies) }, () => label);
    });
    return labels.length > MOST_LABELS ? [] : labelPages(labels, paper, countOf(skip));
  }, [rows, paper, skip, showPrice, top, taxRates]);

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <SectionCard title={t('inventory:barcodes.goods')} description={t('inventory:barcodes.goodsBody')}>
        <div className="flex flex-col gap-4">
          <ScanBox onFound={(found) => add([rowOf(found.item, found.kind === 'box')])} />
          <div className="grid gap-3 md:grid-cols-2">
            <FormField label={t('inventory:barcodes.addItem')}>
              <ItemPicker
                itemType="goods"
                value={null}
                aria-label={t('inventory:barcodes.addItem')}
                onChange={(picked) => {
                  if (picked) void attempt(async () => add([rowOf(await getMaster('items', picked.id))]));
                }}
              />
            </FormField>
            {groupOptions.length > 0 ? (
              <FormField label={t('inventory:barcodes.addGroup')}>
                <Select
                  value=""
                  placeholder={t('inventory:barcodes.pickGroup')}
                  aria-label={t('inventory:barcodes.addGroup')}
                  options={groupOptions}
                  onValueChange={(id) =>
                    void attempt(async () => {
                      const kind = groups.find((g) => g.id === id)?.kind === 'category' ? 'categoryId' : 'groupId';
                      add((await fetchAllMasterPages('items', { [kind]: id, status: 'active', itemType: 'goods', sort: 'name:asc' })).data.map((i) => rowOf(i)));
                    })
                  }
                />
              </FormField>
            ) : null}
          </div>
          {error ? <Alert tone="danger" title={error} /> : null}
          {missing.length > 0 ? (
            <Alert
              tone="info"
              title={t('inventory:barcodes.missing', { count: missing.length })}
              description={
                <Can permission="inventory.edit">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={give.isPending}
                    onClick={() =>
                      void attempt(async () => {
                        const { items } = await give.mutateAsync({ itemIds: missing.slice(0, 200).map((r) => r.item.id) });
                        const given = new Map(items.map((i) => [i.id, i.barcode]));
                        setRows((prev) => prev.map((r) => (given.has(r.item.id) ? { ...r, item: { ...r.item, barcode: given.get(r.item.id)! } } : r)));
                        toast({ tone: 'success', title: t('inventory:barcodes.given', { count: items.length }) });
                      })
                    }
                  >
                    {t('inventory:barcodes.give')}
                  </Button>
                </Can>
              }
            />
          ) : null}
          {rows.length === 0 ? (
            <EmptyState title={t('inventory:barcodes.emptyTitle')} description={t('inventory:barcodes.emptyBody')} />
          ) : (
            <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
              {rows.map((r) => (
                <li key={r.key} className="flex flex-wrap items-center gap-3 p-3">
                  <span className="min-w-0 flex-1 basis-40">
                    <span className="block font-medium">{r.item.name}</span>
                    <span className="block font-mono text-xs text-text-muted">{codeOf(r) ?? t('inventory:barcodes.none')}</span>
                  </span>
                  {r.item.altUnit && r.item.altBarcode ? (
                    <Select
                      className="w-28"
                      aria-label={t('inventory:barcodes.unitOf', { item: r.item.name })}
                      value={r.box ? 'box' : 'piece'}
                      options={[
                        { value: 'piece', label: r.item.unit },
                        { value: 'box', label: r.item.altUnit },
                      ]}
                      onValueChange={(v) => {
                        const next = rowOf(r.item, v === 'box');
                        if (!rows.some((o) => o.key === next.key)) change(r.key, { key: next.key, box: next.box });
                      }}
                    />
                  ) : null}
                  <label className="flex items-center gap-2 text-sm text-text-muted">
                    {t('inventory:barcodes.copies')}
                    <Input className="w-20 text-right" inputMode="numeric" maxLength={4} aria-label={t('inventory:barcodes.copiesOf', { item: r.item.name })} value={r.copies} onChange={(e) => change(r.key, { copies: e.target.value })} />
                  </label>
                  <Button size="sm" variant="ghost" aria-label={t('inventory:barcodes.removeItem', { item: r.item.name })} onClick={() => setRows((prev) => prev.filter((o) => o.key !== r.key))}>
                    {t('common:record.removeRow')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SectionCard>

      <SectionCard title={t('inventory:barcodes.paper')} description={t('inventory:barcodes.paperBody')}>
        <div className="flex flex-col gap-4">
          <FormField label={t('inventory:barcodes.size')}>
            <Select
              aria-label={t('inventory:barcodes.size')}
              value={paper.id}
              onValueChange={setPaperId}
              options={LABEL_PAPERS.map((p) => ({
                value: p.id,
                label:
                  p.across * p.down > 1
                    ? t('inventory:barcodes.sheet', { count: p.across * p.down, width: p.width, height: p.height })
                    : t('inventory:barcodes.roll', { width: p.width, height: p.height }),
              }))}
            />
          </FormField>
          <FormField label={t('inventory:barcodes.top')}>
            <Input aria-label={t('inventory:barcodes.top')} maxLength={40} value={top} onChange={(e) => setTop(e.target.value)} />
          </FormField>
          {paper.across * paper.down > 1 ? (
            <FormField label={t('inventory:barcodes.skip')} hint={t('inventory:barcodes.skipHint')}>
              <Input aria-label={t('inventory:barcodes.skip')} inputMode="numeric" maxLength={2} value={skip} onChange={(e) => setSkip(e.target.value)} />
            </FormField>
          ) : null}
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} />
            {t('inventory:barcodes.showPrice')}
          </label>
          {tight.length > 0 ? <Alert tone="warning" title={t('inventory:barcodes.tight', { items: tight.map((r) => r.item.name).join(', ') })} /> : null}
          {total > MOST_LABELS ? <Alert tone="danger" title={t('inventory:barcodes.tooMany', { most: MOST_LABELS })} /> : null}
          <PrintButton label={t('inventory:barcodes.print', { count: total })} page={paper.page} disabled={pages.length === 0}>
            <LabelSheets pages={pages} paper={paper} />
          </PrintButton>
          {pages[0] ? (
            <div className="overflow-hidden rounded-md border border-border bg-surface-muted p-2" data-testid="label-preview">
              <div style={{ zoom: paper.across * paper.down > 1 ? 0.42 : 1.4 }} className="w-fit shadow-sm">
                <LabelSheets pages={[pages[0]]} paper={paper} />
              </div>
            </div>
          ) : null}
        </div>
      </SectionCard>
    </div>
  );
}

/** `/inventory/barcodes`: labels for the goods, and how the weighing scale writes its own (T-6604). */
export function BarcodesPage() {
  const { t } = useInventoryTranslation();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['view'] });
  const scale = list.filters.view === 'scale';
  return (
    <div className="flex flex-col gap-4">
      <div className="self-start">
        <SegmentedControl
          aria-label={t('inventory:nav.barcodes')}
          options={[
            { value: 'labels', label: t('inventory:barcodes.view.labels') },
            { value: 'scale', label: t('inventory:barcodes.view.scale') },
          ]}
          value={scale ? 'scale' : 'labels'}
          onValueChange={(v) => list.setFilter('view', v === 'scale' ? 'scale' : null)}
        />
      </div>
      {scale ? <ScaleLabelSettings /> : <PrintLabels />}
    </div>
  );
}
