import { lotUpdateBody } from '@books/shared';
import type { LotDetail, LotEntryView, StockMovementKind } from '@books/shared';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { LotStatusChip } from './BatchesPage.js';
import { stockDocumentPath } from '../../entities/stock/index.js';
import { getLot, updateLot } from '../../shared/api/lots.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { enumLabel, useInventoryTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatQuantity } from '../../shared/lib/money.js';
import { ApiErrorState, BackLink, Button, Can, DescriptionList, Drawer, Form, PageSkeleton, PlainTable, SectionCard, StatusChip, col, toast } from '../../shared/ui/index.js';

function Source({ source }: { source: NonNullable<LotEntryView['source']> }) {
  const path = stockDocumentPath(source.type, source.id);
  const number = source.number ?? '—';
  return (
    <span className="flex flex-col">
      {path ? (
        <Link className="text-primary hover:underline" to={path}>
          {number}
        </Link>
      ) : (
        <span>{number}</span>
      )}
      {source.party ? <span className="text-sm text-text-muted">{source.party}</span> : null}
    </span>
  );
}

/** `/inventory/batches/:id`: one batch or serial number, where it is, where it came from and who received it. */
export function BatchPage() {
  const { t } = useInventoryTranslation();
  const { id = '' } = useParams();
  const query = useModuleQuery(['inventory', 'lot', id], (signal) => getLot(id, signal));
  const [editing, setEditing] = useState(false);
  const update = useModuleMutation((body: Parameters<typeof updateLot>[1]) => updateLot(id, body));
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('inventory:nav.batches')} />;
  const lot = query.data;
  if (!lot) return <PageSkeleton variant="detail" />;
  const serial = lot.item.tracking === 'serial';
  const codeLabel = t(serial ? 'inventory:batches.serialNumber' : 'common:lots.batchNumber');
  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/inventory/batches">{t('inventory:batches.back')}</BackLink>
      <SectionCard
        title={lot.code}
        description={lot.item.name}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <LotStatusChip lot={lot} />
            <Can permission="inventory.edit">
              <Button variant="secondary" onClick={() => setEditing(true)}>
                {t('inventory:batches.edit')}
              </Button>
            </Can>
          </div>
        }
      >
        <DescriptionList
          items={[
            { label: t('inventory:batches.col.left'), value: `${formatQuantity(lot.quantity)} ${lot.item.unit}` },
            { label: t('common:lots.expiryDate'), value: lot.expiryOn ? formatDate(lot.expiryOn) : '—' },
            { label: t('inventory:batches.madeOn'), value: lot.madeOn ? formatDate(lot.madeOn) : '—' },
            ...(lot.note ? [{ label: t('inventory:batches.note'), value: lot.note }] : []),
          ]}
        />
        <PlainTable<LotDetail['godowns'][number]>
          tableId="inventory.batch.stores"
          rows={lot.godowns}
          getRowId={(g) => g.godown.id}
          emptyTitle={t('inventory:batches.noneLeft')}
          columns={[
            col('store', t('inventory:batches.col.store'), (g) => g.godown.name, { mobile: 'title' }),
            col('quantity', t('inventory:batches.col.left'), (g) => `${formatQuantity(g.quantity)} ${lot.item.unit}`, { kind: 'number' }),
          ]}
        />
      </SectionCard>
      <SectionCard title={t('inventory:batches.history')} description={t('inventory:batches.historyBody')}>
        <PlainTable<LotEntryView & { key: string }>
          tableId="inventory.batch.history"
          rows={lot.history.map((h, i) => ({ ...h, key: String(i) }))}
          getRowId={(h) => h.key}
          emptyTitle={t('inventory:batches.historyEmpty')}
          columns={[
            col('kind', t('inventory:batches.col.what'), (h) => (
              <span className="flex flex-wrap items-center gap-2">
                {h.kind === 'assigned' ? t('inventory:batches.assigned') : enumLabel(t, 'stockMovementKind', h.kind as StockMovementKind)}
                {h.undone ? <StatusChip tone="neutral">{t('inventory:batches.undone')}</StatusChip> : null}
              </span>
            ), { mobile: 'title' }),
            col('date', t('inventory:batches.col.date'), (h) => formatDate(h.date), { kind: 'date' }),
            col('source', t('inventory:batches.col.document'), (h) => (h.source ? <Source source={h.source} /> : '—')),
            col('store', t('inventory:batches.col.store'), (h) => h.godown.name),
            col('in', t('inventory:batches.col.in'), (h) => (h.direction === 'in' ? formatQuantity(h.quantity) : '—'), { kind: 'number' }),
            col('out', t('inventory:batches.col.out'), (h) => (h.direction === 'out' ? formatQuantity(h.quantity) : '—'), { kind: 'number' }),
          ]}
        />
      </SectionCard>
      <Drawer open={editing} onOpenChange={setEditing} title={t('inventory:batches.edit')} description={t('inventory:batches.editBody')}>
        <Form
          schema={lotUpdateBody}
          initialValues={{ code: lot.code, expiryOn: lot.expiryOn ?? '', madeOn: lot.madeOn ?? '', note: lot.note ?? '', version: lot.version }}
          onCancel={() => setEditing(false)}
          onSubmit={async (body) => {
            await update.mutateAsync(body);
            toast({ tone: 'success', title: t('common:record.saved') });
            setEditing(false);
          }}
          fields={[
            { name: 'code', label: codeLabel, type: 'text', required: true, validation: { maxLength: 60 } },
            { name: 'expiryOn', label: t('common:lots.expiryDate'), type: 'date' },
            { name: 'madeOn', label: t('inventory:batches.madeOn'), type: 'date' },
            { name: 'note', label: t('inventory:batches.note'), type: 'textarea', validation: { maxLength: 500 } },
          ]}
        />
      </Drawer>
    </div>
  );
}
