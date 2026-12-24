import type { LotStatus, LotView, WithoutLotRow } from '@books/shared';
import { CircleAlert, Clock, Package, PackageX } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

import { LotEditor, useLotChoices } from '../../features/pick-lots/index.js';
import { assignLots, getLotSummary, listLots, listStockWithoutLot } from '../../shared/api/lots.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { translateApiError, useInventoryTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { absMoney, formatQuantity } from '../../shared/lib/money.js';
import {
  Alert,
  ApiErrorState,
  Button,
  Can,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  PlainTable,
  RecordTable,
  SegmentedControl,
  Skeleton,
  StatCard,
  StatusChip,
  col,
  toast,
} from '../../shared/ui/index.js';

/** "Expiring soon" on this page means within this many days. */
const SOON_DAYS = 90;
const VIEWS = ['in_stock', 'expiring', 'expired', 'all', 'without'] as const;
type View = (typeof VIEWS)[number];

export const LOT_TONE = { ok: 'success', expiring: 'warning', expired: 'danger' } as const satisfies Record<LotStatus, string>;

export function LotStatusChip({ lot }: { lot: Pick<LotView, 'status' | 'daysLeft'> }) {
  const { t } = useInventoryTranslation();
  const label = lot.status === 'expiring' ? t('inventory:batches.daysLeft', { count: lot.daysLeft ?? 0 }) : t(`inventory:batches.status.${lot.status}`);
  return <StatusChip tone={LOT_TONE[lot.status]}>{label}</StatusChip>;
}

/** Gives stock already held its batches, or says which batch was sold when that was left out. Moves no stock. */
function AssignDialog({ row, onClose }: { row: WithoutLotRow; onClose: () => void }) {
  const { t } = useInventoryTranslation();
  const direction = row.quantity.startsWith('-') ? 'out' : 'in';
  const choices = useLotChoices(row.item.id, row.godown.id);
  const save = useModuleMutation(assignLots);
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{row.item.name}</DialogTitle>
          <DialogDescription>{t(`inventory:batches.assign.${direction}`, { quantity: `${formatQuantity(absMoney(row.quantity))} ${row.item.unit}`, store: row.godown.name })}</DialogDescription>
        </DialogHeader>
        {save.isError ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
        {choices ? (
          <LotEditor
            choices={choices}
            direction={direction}
            quantity={absMoney(row.quantity)}
            value={[]}
            onCancel={onClose}
            onDone={(lots) => {
              if (lots.length === 0) return onClose();
              save.mutate(
                { itemId: row.item.id, godownId: row.godown.id, direction, lots },
                {
                  onSuccess: () => {
                    toast({ tone: 'success', title: t('common:record.saved') });
                    onClose();
                  },
                },
              );
            }}
          />
        ) : (
          <Skeleton className="h-40 w-full" />
        )}
      </DialogContent>
    </Dialog>
  );
}

function WithoutBatch({ toolbarStart }: { toolbarStart: ReactNode }) {
  const { t } = useInventoryTranslation();
  const query = useModuleQuery(['inventory', 'lots', 'without'], listStockWithoutLot);
  const [picked, setPicked] = useState<WithoutLotRow | null>(null);
  // Kept between renders: new columns would replace the button while it is being pressed.
  const columns = useMemo(
    () => [
      col<WithoutLotRow>('item', t('common:record.item'), (r) => <span className="font-medium">{r.item.name}</span>, { mobile: 'title' }),
      col<WithoutLotRow>('store', t('inventory:batches.col.store'), (r) => r.godown.name),
      col<WithoutLotRow>('quantity', t('common:record.quantity'), (r) => `${formatQuantity(absMoney(r.quantity))} ${r.item.unit}`, { kind: 'number' }),
      col<WithoutLotRow>('state', t('inventory:batches.col.status'), (r) => (r.quantity.startsWith('-') ? t('inventory:batches.soldWithout') : t('inventory:batches.heldWithout'))),
      col<WithoutLotRow>('add', t('common:record.actions'), (r) => (
        <Can permission="inventory.edit">
          <Button size="sm" variant="secondary" onClick={() => setPicked(r)}>
            {t(`common:lots.${r.quantity.startsWith('-') ? 'choose' : 'add'}.${r.item.tracking === 'serial' ? 'serial' : 'batch'}`)}
          </Button>
        </Can>
      )),
    ],
    [t],
  );
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-muted">{t('inventory:batches.withoutBody')}</p>
      {query.isError ? (
        <>
          {toolbarStart}
          <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('inventory:nav.batches')} />
        </>
      ) : (
        <PlainTable<WithoutLotRow>
          tableId="inventory.batches.without"
          toolbarStart={toolbarStart}
          rows={query.data?.rows ?? []}
          loading={query.isLoading}
          getRowId={(r) => `${r.item.id}${r.godown.id}`}
          emptyTitle={t('inventory:batches.withoutEmpty')}
          columns={columns}
        />
      )}
      {picked ? <AssignDialog row={picked} onClose={() => setPicked(null)} /> : null}
    </div>
  );
}

/** `/inventory/batches`: what is in stock by batch or serial number, and what is about to expire. */
export function BatchesPage() {
  const { t } = useInventoryTranslation();
  const navigate = useNavigate();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show', 'itemId'] });
  const view: View = VIEWS.find((v) => v === list.filters.show) ?? 'in_stock';
  const summary = useModuleQuery(['inventory', 'lots', 'summary'], (signal) => getLotSummary(SOON_DAYS, signal)).data;
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, show: view === 'without' ? 'all' : view, days: SOON_DAYS, itemId: list.filters.itemId } as const;
  const query = useModuleQuery(['inventory', 'lots', params], (signal) => listLots(params, signal), view !== 'without');
  const show = (next: View) => list.setFilter('show', next === 'in_stock' ? null : next);

  const cards = [
    { view: 'in_stock', tone: 'primary', icon: Package, value: summary?.inStock },
    { view: 'expiring', tone: 'warning', icon: Clock, value: summary?.expiring },
    { view: 'expired', tone: 'danger', icon: CircleAlert, value: summary?.expired },
    { view: 'without', tone: 'info', icon: PackageX, value: summary?.withoutLot },
  ] as const;

  const views = (
    <SegmentedControl aria-label={t('inventory:batches.col.status')} options={VIEWS.map((v) => ({ value: v, label: t(`inventory:batches.show.${v}`) }))} value={view} onValueChange={(v) => show(VIEWS.find((x) => x === v) ?? 'in_stock')} />
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <StatCard key={c.view} tone={c.tone} icon={c.icon} label={t(`inventory:batches.card.${c.view}`, { days: SOON_DAYS })} value={c.value === undefined ? '…' : String(c.value)} />
        ))}
      </div>
      {view === 'without' ? (
        <WithoutBatch toolbarStart={views} />
      ) : (
        <RecordTable<LotView>
          tableId="inventory.batches"
          query={query}
          list={list}
          searchPlaceholder={t('inventory:batches.search')}
          toolbarStart={views}
          what={t('inventory:nav.batches')}
          emptyTitle={t('inventory:batches.emptyTitle')}
          emptyBody={t('inventory:batches.emptyBody')}
          onRowClick={(r) => navigate(`/inventory/batches/${r.id}`)}
          columns={[
            col('code', t('inventory:batches.col.code'), (r) => <span className="font-medium">{r.code}</span>, { mobile: 'title' }),
            col('item', t('common:record.item'), (r) => r.item.name, { mobile: 'subtitle' }),
            col('expiry', t('common:lots.expiryDate'), (r) => (r.expiryOn ? formatDate(r.expiryOn) : '—'), { kind: 'date' }),
            col('quantity', t('inventory:batches.col.left'), (r) => `${formatQuantity(r.quantity)} ${r.item.unit}`, { kind: 'number' }),
            col('status', t('inventory:batches.col.status'), (r) => <LotStatusChip lot={r} />, { kind: 'status' }),
          ]}
        />
      )}
    </div>
  );
}
