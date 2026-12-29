import { packingSetupBody } from '@books/shared';
import type { PackingSetup, PackingUsage } from '@books/shared';
import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { ItemPicker } from '../../entities/item/index.js';
import type { ItemOption } from '../../entities/item/index.js';
import { LowStockChip } from '../../entities/stock/index.js';
import { getPackingSetup, getPackingUsage, listPackingSetups, savePackingSetup } from '../../shared/api/packing.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useInventoryTranslation } from '../../shared/i18n/index.js';
import { todayIso } from '../../shared/lib/dates.js';
import { formatQuantity } from '../../shared/lib/money.js';
import { ApiErrorState, Button, Can, CardSkeleton, Checkbox, DateRangePicker, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Form, LineEditor, PlainTable, QuantityField, RecordTable, SegmentedControl, col, toast } from '../../shared/ui/index.js';

interface Row {
  materialItemId: ItemOption | null;
  quantity: string;
  perQuantity: string;
  roundUp: boolean;
}
type Material = PackingSetup['materials'][number];
const newRow = (): Row => ({ materialItemId: null, quantity: '1', perQuantity: '1', roundUp: true });
const plain = (v: string): string => (v.includes('.') ? v.replace(/\.?0+$/, '') : v);

/** "1 BOX for every 12 PCS" */
function useMaterialText() {
  const { t } = useInventoryTranslation();
  return (m: Material, unit: string) => t('inventory:packing.rule', { quantity: formatQuantity(m.quantity), material: m.material.name, per: formatQuantity(m.perQuantity), unit });
}

function SetupForm({ setup, onClose }: { setup: PackingSetup; onClose: () => void }) {
  const { t } = useInventoryTranslation();
  const save = useModuleMutation((body: Parameters<typeof savePackingSetup>[1]) => savePackingSetup(setup.item.id, body));
  return (
    <Form
      schema={packingSetupBody}
      initialValues={{
        materials: setup.materials.length > 0 ? setup.materials.map((m): Row => ({ materialItemId: m.material, quantity: plain(m.quantity), perQuantity: plain(m.perQuantity), roundUp: m.roundUp })) : [newRow()],
      }}
      toBody={({ materials }) => ({ materials: materials.map((m) => ({ ...m, materialItemId: m.materialItemId?.id ?? null })) })}
      onCancel={onClose}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('common:record.saved') });
        onClose();
      }}
      fields={[]}
    >
      {({ values, set, errorOf }) => (
        <LineEditor<Row>
          title={t('inventory:packing.materials')}
          path="materials"
          errorOf={errorOf}
          rows={values.materials}
          onChange={(materials) => set({ materials })}
          newRow={newRow}
          columns={[
            {
              key: 'materialItemId',
              label: t('inventory:packing.material'),
              render: (m, change, label, error) => <ItemPicker itemType="goods" aria-label={label} aria-invalid={error !== undefined} value={m.materialItemId} onChange={(materialItemId) => change({ materialItemId })} />,
            },
            { key: 'quantity', label: t('inventory:packing.howMuch'), width: 'md:w-24', render: (m, change, label) => <QuantityField aria-label={label} value={m.quantity} onChange={(quantity) => change({ quantity })} /> },
            {
              key: 'perQuantity',
              label: t('inventory:packing.forEvery', { unit: setup.item.unit }),
              width: 'md:w-32',
              render: (m, change, label) => <QuantityField aria-label={label} value={m.perQuantity} onChange={(perQuantity) => change({ perQuantity })} />,
            },
            {
              key: 'roundUp',
              label: t('inventory:packing.wholeOnly'),
              width: 'md:w-28',
              render: (m, change, label) => <Checkbox aria-label={label} checked={m.roundUp} onChange={(e) => change({ roundUp: e.target.checked })} />,
            },
          ]}
        />
      )}
    </Form>
  );
}

function SetupDialog({ item, onClose }: { item: { id: string; name: string }; onClose: () => void }) {
  const { t } = useInventoryTranslation();
  const query = useModuleQuery(['inventory', 'packing', 'item', item.id], (signal) => getPackingSetup(item.id, signal));
  const setup = query.data?.item.id === item.id && !query.isFetching ? query.data : undefined;
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('inventory:packing.setupOf', { item: item.name })}</DialogTitle>
          <DialogDescription>{t('inventory:packing.setupBody')}</DialogDescription>
        </DialogHeader>
        {query.isError ? <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('inventory:nav.packing')} /> : setup ? <SetupForm setup={setup} onClose={onClose} /> : <CardSkeleton className="h-40" />}
      </DialogContent>
    </Dialog>
  );
}

function Setups({ views }: { views: ReactNode }) {
  const { t } = useInventoryTranslation();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['view'] });
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined };
  const query = useModuleQuery(['inventory', 'packing', 'setups', params], (signal) => listPackingSetups(params, signal));
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState<{ id: string; name: string } | null>(null);
  const text = useMaterialText();
  return (
    <>
      <RecordTable<PackingSetup>
        tableId="inventory.packing"
        query={query}
        list={list}
        what={t('inventory:nav.packing')}
        searchPlaceholder={t('inventory:packing.search')}
        toolbarStart={views}
        toolbarEnd={
          <Can permission="inventory.edit">
            {picking ? (
              <ItemPicker
                className="w-64"
                itemType="goods"
                value={null}
                aria-label={t('inventory:packing.pickItem')}
                placeholder={t('inventory:packing.pickItem')}
                onChange={(item) => {
                  if (!item) return;
                  setPicking(false);
                  setOpen(item);
                }}
              />
            ) : (
              <Button onClick={() => setPicking(true)}>
                <Plus aria-hidden="true" className="h-4 w-4" />
                {t('inventory:packing.add')}
              </Button>
            )}
          </Can>
        }
        emptyTitle={t('inventory:packing.emptyTitle')}
        emptyBody={t('inventory:packing.emptyBody')}
        getRowId={(r) => r.item.id}
        onRowClick={(r) => setOpen(r.item)}
        columns={[
          col('item', t('inventory:packing.goods'), (r) => <span className="font-medium">{r.item.name}</span>, { mobile: 'title' }),
          col('materials', t('inventory:packing.goesWith'), (r) => (
            <span className="flex flex-col">
              {r.materials.map((m) => (
                <span key={m.material.id}>{text(m, r.item.unit)}</span>
              ))}
            </span>
          )),
        ]}
      />
      {open ? <SetupDialog item={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

const thisMonth = () => {
  const to = todayIso();
  return { from: `${to.slice(0, 8)}01`, to };
};

function Usage({ views }: { views: ReactNode }) {
  const { t } = useInventoryTranslation();
  const [range, setRange] = useState(thisMonth);
  const query = useModuleQuery(['inventory', 'packing', 'usage', range], (signal) => getPackingUsage(range, signal));
  const columns = useMemo(
    () => [
      col<PackingUsage['rows'][number]>('material', t('inventory:packing.material'), (r) => <span className="font-medium">{r.material.name}</span>, { mobile: 'title' }),
      col<PackingUsage['rows'][number]>('used', t('inventory:packing.used'), (r) => `${formatQuantity(r.used)} ${r.material.unit}`, { kind: 'number' }),
      col<PackingUsage['rows'][number]>('onHand', t('inventory:packing.left'), (r) => (
        <span className="inline-flex items-center justify-end gap-2">
          {r.low ? <LowStockChip /> : null}
          {`${formatQuantity(r.onHand)} ${r.material.unit}`}
        </span>
      ), { kind: 'number' }),
      col<PackingUsage['rows'][number]>('reorder', t('inventory:stock.col.reorderLevel'), (r) => (/[1-9]/.test(r.reorderLevel) ? formatQuantity(r.reorderLevel) : '—'), { kind: 'number' }),
    ],
    [t],
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <DateRangePicker label={t('inventory:packing.days')} from={range.from} to={range.to} onChange={({ from, to }) => setRange(from && to ? { from, to } : thisMonth())} />
      </div>
      <PlainTable<PackingUsage['rows'][number]>
        tableId="inventory.packing.usage"
        toolbarStart={views}
        rows={query.data?.rows ?? []}
        loading={query.isLoading}
        error={query.isError ? <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('inventory:nav.packing')} /> : undefined}
        getRowId={(r) => r.material.id}
        emptyTitle={t('inventory:packing.usageEmpty')}
        columns={columns}
      />
    </div>
  );
}

/** `/inventory/packing`: which boxes, bags and tape go with which goods, and how much of it was used (T-6605). */
export function PackingPage() {
  const { t } = useInventoryTranslation();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['view'] });
  const usage = list.filters.view === 'usage';
  const views = (
    <SegmentedControl
      aria-label={t('inventory:nav.packing')}
      options={[
        { value: 'setup', label: t('inventory:packing.view.setup') },
        { value: 'usage', label: t('inventory:packing.view.usage') },
      ]}
      value={usage ? 'usage' : 'setup'}
      onValueChange={(v) => list.setFilter('view', v === 'usage' ? 'usage' : null)}
    />
  );
  return usage ? <Usage views={views} /> : <Setups views={views} />;
}
