import { yardLotBody } from '@books/shared';
import type { YardLotBody, YardLotQuery, YardLotView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { ItemPicker } from '../../entities/item/index.js';
import type { ItemOption } from '../../entities/item/index.js';
import { PartySelect } from '../../entities/party/index.js';
import type { PartyOption } from '../../entities/party/index.js';
import { createYardLot, listYardLots } from '../../shared/api/market-yard.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useMarketYardTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity } from '../../shared/lib/money.js';
import { Button, Can, Drawer, Form, RecordTable, SegmentedControl, StatusChip, col, toast } from '../../shared/ui/index.js';

const TONES = { open: 'info', sold: 'success', voided: 'neutral' } as const;

/** `/market-yard/lots`: what sellers brought in, and how much of it is still to be sold. */
export function YardLotsPage() {
  const { t } = useMarketYardTranslation();
  const navigate = useNavigate();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show'] });
  const status = (list.filters.show ?? 'open') as YardLotQuery['status'];
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, status };
  const query = useModuleQuery(['market-yard', 'lots', params], (signal) => listYardLots(params, signal));
  const [adding, setAdding] = useState(false);
  const create = useModuleMutation(createYardLot);
  return (
    <>
      <RecordTable<YardLotView>
        tableId="market-yard.lots"
        query={query}
        list={list}
        what={t('marketYard:lots.what')}
        searchPlaceholder={t('marketYard:lots.search')}
        emptyTitle={t('marketYard:lots.emptyTitle')}
        emptyBody={t('marketYard:lots.emptyBody')}
        onRowClick={(r) => navigate(`/market-yard/lots/${r.id}`)}
        toolbarStart={
          <SegmentedControl
            aria-label={t('marketYard:field.status')}
            options={(['open', 'sold', 'all'] as const).map((v) => ({ value: v, label: t(`marketYard:status.${v}`) }))}
            value={status}
            onValueChange={(v) => list.setFilter('show', v === 'open' ? null : v)}
          />
        }
        toolbarEnd={
          <Can permission="sales.create">
            <Button type="button" onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('marketYard:lots.new')}
            </Button>
          </Can>
        }
        columns={[
          col('code', t('marketYard:field.code'), (r) => <span className="font-medium">{r.code}</span>),
          col('date', t('marketYard:field.date'), (r) => formatDate(r.date), { kind: 'date' }),
          col('seller', t('marketYard:field.seller'), (r) => r.seller.name, { mobile: 'title' }),
          col('item', t('marketYard:field.item'), (r) => r.item.name, { mobile: 'subtitle' }),
          col('bags', t('marketYard:field.bags'), (r) => String(r.bags), { kind: 'number' }),
          col('weight', t('marketYard:field.weight'), (r) => formatQuantity(r.weight), { kind: 'number' }),
          col('sold', t('marketYard:field.sold'), (r) => t('marketYard:lot.soldOf', { bags: r.soldBags, weight: formatQuantity(r.soldWeight) }), { kind: 'number' }),
          col('amount', t('marketYard:field.amount'), (r) => formatMoney(r.soldAmount), { kind: 'money' }),
          col('status', t('marketYard:field.status'), (r) => <StatusChip tone={TONES[r.status]}>{t(`marketYard:status.${r.status}`)}</StatusChip>, { kind: 'status' }),
        ]}
      />
      <Drawer open={adding} onOpenChange={setAdding} size="lg" title={t('marketYard:lots.new')}>
        {adding ? (
          <Form
            schema={yardLotBody}
            initialValues={{ date: todayIso(), sellerId: null as PartyOption | null, itemId: null as ItemOption | null, bags: '', weight: '', vehicle: '', note: '' }}
            onCancel={() => setAdding(false)}
            onSubmit={async (body: YardLotBody) => {
              const lot = await create.mutateAsync(body);
              toast({ tone: 'success', title: t('common:record.saved') });
              navigate(`/market-yard/lots/${lot.id}`);
            }}
            fields={[
              { name: 'date', label: t('marketYard:field.date'), type: 'date', required: true },
              { name: 'sellerId', label: t('marketYard:field.seller'), type: 'custom', required: true, render: ({ value, onChange }) => <PartySelect value={value as PartyOption | null} onChange={onChange} /> },
              { name: 'itemId', label: t('marketYard:field.item'), type: 'custom', required: true, hint: t('marketYard:lots.itemHint'), render: ({ value, onChange }) => <ItemPicker itemType="goods" value={value as ItemOption | null} onChange={onChange} /> },
              { name: 'bags', label: t('marketYard:field.bags'), type: 'number', required: true, hint: t('marketYard:lots.bagsHint') },
              { name: 'weight', label: t('marketYard:field.weight'), type: 'quantity', hint: t('marketYard:lots.weightHint') },
              { name: 'vehicle', label: t('marketYard:field.vehicle'), type: 'text', uppercase: true, validation: { maxLength: 40 } },
              { name: 'note', label: t('marketYard:field.note'), type: 'text', wide: true, validation: { maxLength: 300 } },
            ]}
          />
        ) : null}
      </Drawer>
    </>
  );
}
