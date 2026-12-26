import { LONG_TERM_MONTHS, SCRIP_KINDS, scripBody, scripUpdateBody } from '@books/shared';
import type { ScripBody, ScripKind, ScripListQuery, ScripUpdateBody, ScripView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { createScrip, listScrips, updateScrip } from '../../shared/api/shares.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useSharesTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatRate } from '../../shared/lib/money.js';
import { Button, Can, Drawer, Form, RecordTable, SegmentedControl, StatusChip, col, toast } from '../../shared/ui/index.js';

function ScripForm({ scrip, onDone }: { scrip: ScripView | null; onDone: () => void }) {
  const { t } = useSharesTranslation();
  const create = useModuleMutation(createScrip);
  const update = useModuleMutation(({ id, ...body }: ScripUpdateBody & { id: string }) => updateScrip(id, body));
  return (
    <Form<{ name: string; symbol: string; isin: string; kind: string; longTermMonths: string; status: string; version: number }, ScripBody | ScripUpdateBody>
      schema={scrip ? scripUpdateBody : scripBody}
      initialValues={{ name: scrip?.name ?? '', symbol: scrip?.symbol ?? '', isin: scrip?.isin ?? '', kind: scrip?.kind ?? 'listed', longTermMonths: scrip ? String(scrip.longTermMonths) : '', status: scrip?.status ?? 'active', version: scrip?.version ?? 0 }}
      // The usual period follows the type until the person types one.
      derive={(patch) => (patch.kind === undefined ? patch : { ...patch, longTermMonths: '' })}
      toBody={({ status, version, ...v }) => ({
        ...v,
        symbol: v.symbol || null,
        isin: v.isin || null,
        longTermMonths: v.longTermMonths === '' ? null : Number(v.longTermMonths),
        ...(scrip ? { status, version } : {}),
      })}
      onCancel={onDone}
      onSubmit={async (body) => {
        if (scrip) await update.mutateAsync({ id: scrip.id, ...(body as ScripUpdateBody) });
        else await create.mutateAsync(body as ScripBody);
        toast({ tone: 'success', title: t('common:record.saved') });
        onDone();
      }}
      fields={[
        { name: 'name', label: t('shares:field.name'), type: 'text', required: true, validation: { maxLength: 120 } },
        { name: 'kind', label: t('shares:field.kind'), type: 'select', required: true, options: SCRIP_KINDS.map((v) => ({ value: v, label: t(`shares:kind.${v}`) })) },
        { name: 'symbol', label: t('shares:field.symbol'), type: 'text', uppercase: true, validation: { maxLength: 20 } },
        { name: 'isin', label: t('shares:field.isin'), type: 'text', uppercase: true, validation: { maxLength: 12 } },
        { name: 'longTermMonths', label: t('shares:field.months'), type: 'number', hint: (v) => t('shares:hint.months', { count: LONG_TERM_MONTHS[v.kind as ScripKind] }), validation: { maxLength: 3 } },
        { name: 'status', label: t('shares:field.status'), type: 'select', show: () => scrip !== null, options: (['active', 'inactive'] as const).map((v) => ({ value: v, label: t(`shares:status.${v}`) })) },
      ]}
    />
  );
}

/** `/shares/scrips`: the companies and funds that can be bought and sold. */
export function ScripsPage() {
  const { t } = useSharesTranslation();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show'] });
  const status = (list.filters.show ?? 'active') as ScripListQuery['status'];
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, status };
  const query = useModuleQuery(['shares', 'scrips', params], (signal) => listScrips(params, signal));
  const [open, setOpen] = useState<ScripView | 'new' | null>(null);
  const close = () => setOpen(null);
  return (
    <>
      <RecordTable<ScripView>
        tableId="shares.scrips"
        query={query}
        list={list}
        what={t('shares:scrip.what')}
        searchPlaceholder={t('shares:scrip.search')}
        emptyTitle={t('shares:scrip.emptyTitle')}
        emptyBody={t('shares:scrip.emptyBody')}
        toolbarStart={
          <SegmentedControl
            aria-label={t('shares:field.status')}
            options={(['active', 'inactive', 'all'] as const).map((v) => ({ value: v, label: t(`shares:status.${v}`) }))}
            value={status}
            onValueChange={(v) => list.setFilter('show', v === 'active' ? null : v)}
          />
        }
        toolbarEnd={
          <Can permission="accounting.create">
            <Button type="button" onClick={() => setOpen('new')}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('shares:scrip.add')}
            </Button>
          </Can>
        }
        columns={[
          col('name', t('shares:field.name'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
          col('symbol', t('shares:field.symbol'), (r) => r.symbol ?? '—', { mobile: 'subtitle' }),
          col('isin', t('shares:field.isin'), (r) => r.isin ?? '—'),
          col('kind', t('shares:field.kind'), (r) => t(`shares:kind.${r.kind}`)),
          col('months', t('shares:field.months'), (r) => String(r.longTermMonths), { kind: 'number' }),
          col('price', t('shares:field.price'), (r) => (r.price ? formatRate(r.price) : '—'), { kind: 'money' }),
          col('priceDate', t('shares:field.priceDate'), (r) => (r.priceDate ? formatDate(r.priceDate) : '—'), { kind: 'date' }),
          col('status', t('shares:field.status'), (r) => <StatusChip tone={r.status === 'active' ? 'success' : 'neutral'}>{t(`shares:status.${r.status}`)}</StatusChip>, { kind: 'status' }),
          col('actions', t('common:record.actions'), (r) => (
            <Can permission="accounting.edit">
              <Button size="sm" variant="secondary" onClick={() => setOpen(r)}>
                {t('common:actions.edit')}
              </Button>
            </Can>
          )),
        ]}
      />
      <Drawer open={open !== null} onOpenChange={(o) => (o ? undefined : close())} title={t(open === 'new' ? 'shares:scrip.add' : 'shares:scrip.edit')}>
        {open ? <ScripForm key={open === 'new' ? 'new' : open.id} scrip={open === 'new' ? null : open} onDone={close} /> : null}
      </Drawer>
    </>
  );
}
