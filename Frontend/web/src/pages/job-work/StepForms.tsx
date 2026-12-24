import { jobFinishBody, jobGoodsBody } from '@books/shared';
import type { JobFinishBody, JobGoodsBody, JobOrderDetail, LotPick } from '@books/shared';

import { ItemPicker } from '../../entities/item/index.js';
import type { ItemOption } from '../../entities/item/index.js';
import { LotPicker } from '../../features/pick-lots/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useJobWorkTranslation } from '../../shared/i18n/index.js';
import { blankToNull } from '../../shared/lib/blank-to-null.js';
import { todayIso } from '../../shared/lib/dates.js';
import { lotsBody } from '../../shared/lib/lots.js';
import { formatQuantity } from '../../shared/lib/money.js';
import { LineEditor, QuantityField, Form } from '../../shared/ui/index.js';

type GoodsKind = JobGoodsBody['kind'];
interface GoodsRow {
  itemId: ItemOption | null;
  quantity: string;
  lots: LotPick[];
}
/** Quantities here only fill in a form; the server works out what counts. */
const tidy = (n: number): string => String(Number(Math.max(n, 0).toFixed(4)));
const option = (item: { id: string; name: string }, unit: string): ItemOption => ({ ...item, code: null, unit });

/** What a step most likely moves: the material still to give, what is still out, or the finished goods waiting. */
function suggested(o: JobOrderDetail, kind: GoodsKind): GoodsRow[] {
  if (kind === 'deliver') return [{ itemId: option(o.item, o.unit), quantity: o.ready, lots: [] }];
  return o.materials
    .map((m) => ({ itemId: option(m.item, m.unit), quantity: kind === 'material' ? tidy(Number(m.planned) - Number(m.given)) : m.out, lots: [] }))
    .filter((r) => Number(r.quantity) > 0);
}

/** Material going out or coming back, or finished goods going to the customer. */
export function GoodsForm({ order: o, kind, onSubmit, onCancel }: { order: JobOrderDetail; kind: GoodsKind; onSubmit: (body: JobGoodsBody) => Promise<unknown>; onCancel: () => void }) {
  const { t } = useJobWorkTranslation();
  const rows = suggested(o, kind);
  // Only our own goods sit in our stock, so only they have batches to choose; unused material comes back from the worker's store.
  const store = kind === 'return' ? o.awayGodownId : o.fromGodownId;
  return (
    <Form
      schema={jobGoodsBody}
      initialValues={{ date: todayIso(), reference: '', note: '', lines: rows.length > 0 ? rows : [{ itemId: null, quantity: '', lots: [] } as GoodsRow] }}
      toBody={({ lines, ...v }) => ({ ...blankToNull(v), kind, lines: lines.map((l) => ({ itemId: l.itemId?.id ?? null, quantity: l.quantity || null, ...lotsBody(l.lots) })) })}
      submitLabel={kind === 'deliver' ? t('jobWork:step.received.deliver.action') : t(`jobWork:step.${o.side}.${kind}.action`)}
      onSubmit={onSubmit}
      onCancel={onCancel}
      fields={[
        { name: 'date', label: t('jobWork:field.date'), type: 'date', required: true },
        { name: 'reference', label: t('jobWork:field.reference'), type: 'text', validation: { maxLength: 40 }, hint: t('jobWork:step.referenceHint') },
        { name: 'note', label: t('jobWork:field.note'), type: 'text', validation: { maxLength: 300 }, wide: true },
      ]}
    >
      {({ values, set, errorOf }) => (
        <LineEditor<GoodsRow>
          title={t('jobWork:field.goods')}
          path="lines"
          errorOf={errorOf}
          rows={values.lines}
          onChange={(lines) => set({ lines })}
          newRow={() => ({ itemId: null, quantity: '', lots: [] })}
          columns={[
            {
              key: 'itemId',
              label: t('common:record.item'),
              render: (l, change, label, error) => <ItemPicker itemType="goods" disabled={kind === 'deliver'} aria-label={label} aria-invalid={error !== undefined} value={l.itemId} onChange={(itemId) => change({ itemId, lots: [] })} />,
            },
            {
              key: 'quantity',
              label: t('common:record.quantity'),
              width: 'md:w-44',
              render: (l, change, label) => (
                <>
                  <QuantityField aria-label={label} value={l.quantity} onChange={(quantity) => change({ quantity })} />
                  {o.side === 'sent' ? <LotPicker item={l.itemId} quantity={l.quantity} godownId={store ?? undefined} direction="out" value={l.lots} onChange={(lots) => change({ lots })} /> : null}
                </>
              ),
            },
          ]}
        />
      )}
    </Form>
  );
}

interface UsedRow {
  itemId: string;
  name: string;
  unit: string;
  out: string;
  quantity: string;
  lost: string;
}
/** The planned share of each material for this many finished units, never more than is still out. */
const usedFor = (o: JobOrderDetail, quantity: string): UsedRow[] =>
  o.materials
    .filter((m) => Number(m.out) > 0)
    .map((m) => ({ itemId: m.item.id, name: m.item.name, unit: m.unit, out: m.out, quantity: tidy(Math.min(Number(m.out), (Number(m.planned) * (Number(quantity) || 0)) / Number(o.quantity))), lost: '' }));

/** Finished units, the material that went into them, and what was lost on the way. */
export function JobFinishForm({ order: o, onSubmit, onCancel }: { order: JobOrderDetail; onSubmit: (body: JobFinishBody) => Promise<unknown>; onCancel: () => void }) {
  const { t } = useJobWorkTranslation();
  const seesCost = usePermission('accounting.view');
  const left = tidy(Number(o.quantity) - Number(o.finished));
  return (
    <Form
      schema={jobFinishBody}
      initialValues={{ date: todayIso(), quantity: left, charge: '', reference: '', note: '', lots: [] as LotPick[], used: usedFor(o, left), own: [] as GoodsRow[] }}
      derive={(patch) => (patch.quantity === undefined ? patch : { ...patch, used: usedFor(o, patch.quantity) })}
      toBody={({ lots, used, own, charge, ...v }) => ({
        ...blankToNull(v),
        // Left empty, the server works it out from the order's rate.
        ...(charge ? { charge } : {}),
        ...lotsBody(lots),
        used: used.map((u) => ({ itemId: u.itemId, quantity: u.quantity || null, lost: u.lost || null })),
        own: own.map((l) => ({ itemId: l.itemId?.id ?? null, quantity: l.quantity || null, ...lotsBody(l.lots) })),
      })}
      submitLabel={t(`jobWork:step.${o.side}.finish.action`)}
      onSubmit={onSubmit}
      onCancel={onCancel}
      fields={[
        { name: 'date', label: t('jobWork:field.date'), type: 'date', required: true },
        { name: 'quantity', label: t('jobWork:finish.good'), type: 'quantity', required: true },
        { name: 'charge', label: t('jobWork:field.charge'), type: 'money', hint: t(`jobWork:finish.chargeHint.${o.side}`), show: () => seesCost },
        { name: 'reference', label: t('jobWork:field.reference'), type: 'text', validation: { maxLength: 40 }, hint: t('jobWork:step.referenceHint') },
        { name: 'note', label: t('jobWork:field.note'), type: 'text', validation: { maxLength: 300 }, wide: true },
      ]}
    >
      {({ values, set, errorOf }) => (
        <div className="flex flex-col gap-6">
          {o.side === 'sent' ? <LotPicker item={o.tracking === 'none' ? null : o.item} quantity={values.quantity} direction="in" value={values.lots} onChange={(lots) => set({ lots })} /> : null}
          <section className="flex flex-col gap-3" aria-label={t('jobWork:finish.used')}>
            <h3 className="text-sm font-semibold text-text">{t('jobWork:finish.used')}</h3>
            {values.used.map((u, i) => {
              const change = (patch: Partial<UsedRow>) => set({ used: values.used.map((row, at) => (at === i ? { ...row, ...patch } : row)) });
              const error = errorOf(`used.${i}.quantity`) ?? errorOf(`used.${i}.lost`);
              return (
                <div key={u.itemId} className="grid items-end gap-3 rounded-md border border-border p-3 md:grid-cols-[1fr_8rem_8rem]">
                  <div className="min-w-0 self-center text-sm">
                    <span className="font-medium text-text">{u.name}</span>
                    <span className="block text-text-muted">{t('jobWork:finish.stillOut', { quantity: `${formatQuantity(u.out)} ${u.unit}` })}</span>
                  </div>
                  <label className="flex flex-col gap-1 text-xs text-text-muted">
                    {t('jobWork:field.used')}
                    <QuantityField aria-label={`${t('jobWork:field.used')}: ${u.name}`} value={u.quantity} onChange={(quantity) => change({ quantity })} />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-text-muted">
                    {t('jobWork:field.lost')}
                    <QuantityField aria-label={`${t('jobWork:field.lost')}: ${u.name}`} value={u.lost} onChange={(lost) => change({ lost })} />
                  </label>
                  {error ? <p className="text-xs text-danger md:col-span-full">{error}</p> : null}
                </div>
              );
            })}
            {values.used.length === 0 ? <p className="text-sm text-text-muted">{t('jobWork:finish.nothingOut')}</p> : null}
          </section>
          {o.side === 'received' ? (
            <LineEditor<GoodsRow>
              title={t('jobWork:finish.own')}
              path="own"
              errorOf={errorOf}
              rows={values.own}
              onChange={(own) => set({ own })}
              newRow={() => ({ itemId: null, quantity: '', lots: [] })}
              columns={[
                { key: 'itemId', label: t('common:record.item'), render: (l, change, label, error) => <ItemPicker itemType="goods" aria-label={label} aria-invalid={error !== undefined} value={l.itemId} onChange={(itemId) => change({ itemId, lots: [] })} /> },
                {
                  key: 'quantity',
                  label: t('common:record.quantity'),
                  width: 'md:w-44',
                  render: (l, change, label) => (
                    <>
                      <QuantityField aria-label={label} value={l.quantity} onChange={(quantity) => change({ quantity })} />
                      <LotPicker item={l.itemId} quantity={l.quantity} godownId={o.fromGodownId ?? undefined} direction="out" value={l.lots} onChange={(lots) => change({ lots })} />
                    </>
                  ),
                },
              ]}
            />
          ) : null}
        </div>
      )}
    </Form>
  );
}
