import { posReturnBody } from '@books/shared';
import type { LotPick, PosReturnBody, PosSaleDetail } from '@books/shared';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { Receipt } from './Receipt.js';
import { LotPicker } from '../../features/pick-lots/index.js';
import { getCounter, getPosSale, returnPosSale, undoPosSale } from '../../shared/api/pos.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePosTranslation } from '../../shared/i18n/index.js';
import { newIdempotencyKey } from '../../shared/lib/idempotency.js';
import { lotsBody } from '../../shared/lib/lots.js';
import { formatQuantity } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, BackLink, Button, Can, Drawer, Form, FormField, PageSkeleton, QuantityField, ReasonAction, StatusChip, toast } from '../../shared/ui/index.js';

const LINES = 'lines';
const LinesError = ({ message }: { message: string | undefined }) => (message ? <Alert tone="danger" title={message} /> : null);

function ReturnForm({ sale, onSubmit, onCancel }: { sale: PosSaleDetail; onSubmit: (body: PosReturnBody) => Promise<unknown>; onCancel: () => void }) {
  const { t } = usePosTranslation();
  const counter = useModuleQuery(['pos', 'counter'], getCounter);
  const [clientRef] = useState(newIdempotencyKey);
  const lines = sale.lines.filter((l) => Number(l.returnable) > 0);
  return (
    <Form
      schema={posReturnBody}
      initialValues={{ method: 'cash' as string, reference: '', reason: '', back: Object.fromEntries(lines.map((l) => [l.id, ''])) as Record<string, string>, lots: {} as Record<string, LotPick[]> }}
      toBody={({ back, lots, reference, ...v }) => ({ ...v, clientRef, reference: reference || null, lines: lines.filter((l) => Number(back[l.id]) > 0).map((l) => ({ lineId: l.id, quantity: back[l.id], ...lotsBody(lots[l.id] ?? []) })) })}
      submitLabel={t('pos:sale.return')}
      onSubmit={onSubmit}
      onCancel={onCancel}
      fields={[
        { name: 'method', label: t('pos:sale.refundBy'), type: 'select', required: true, options: (counter.data?.methods ?? (['cash'] as const)).map((m) => ({ value: m, label: t(`pos:method.${m}`) })) },
        { name: 'reference', label: t('pos:field.reference'), type: 'text', validation: { maxLength: 40 }, show: (v) => v.method !== 'cash' },
        { name: 'reason', label: t('common:record.reason'), type: 'text', required: true, wide: true, validation: { maxLength: 300 } },
      ]}
    >
      {({ values, set, errorOf }) => (
        <div className="flex flex-col gap-3">
          <LinesError message={errorOf(LINES)} />
          {lines.map((l) => (
            <div key={l.id} className="flex flex-col gap-1">
              <FormField label={l.item.name} hint={t('pos:sale.returnable', { count: Number(l.returnable) })}>
                <QuantityField placeholder={formatQuantity('0')} value={values.back[l.id] ?? ''} onChange={(q) => set({ back: { ...values.back, [l.id]: q } })} />
              </FormField>
              <LotPicker item={l.item} quantity={values.back[l.id] ?? ''} direction="in" value={values.lots[l.id] ?? []} onChange={(next) => set({ lots: { ...values.lots, [l.id]: next } })} />
            </div>
          ))}
        </div>
      )}
    </Form>
  );
}

/** `/pos/sales/:id`: one receipt, to print again, take goods back or undo. */
export function PosSalePage() {
  const { t } = usePosTranslation();
  const navigate = useNavigate();
  const { id = '' } = useParams();
  const query = useModuleQuery(['pos', 'sale', id], (signal) => getPosSale(id, signal));
  const [returning, setReturning] = useState(false);
  const undo = useModuleMutation((reason: string) => undoPosSale(id, reason));
  const takeBack = useModuleMutation((body: PosReturnBody) => returnPosSale(id, body));
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('pos:tab.sales')} />;
  const s = query.data;
  if (!s) return <PageSkeleton variant="detail" />;
  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/pos/sales">{t('pos:sale.back')}</BackLink>
      <div className="flex flex-wrap items-center gap-2">
        {s.undone ? <StatusChip tone="neutral">{t('pos:sale.undone')}</StatusChip> : null}
        {s.kind === 'return' ? <StatusChip tone="warning">{t('pos:sale.returned')}</StatusChip> : null}
        {s.reason ? <span className="text-sm text-text-muted">{s.reason}</span> : null}
        {s.lines.some((l) => Number(l.returnable) > 0) ? (
          <Can permission="pos.create">
            <Button onClick={() => setReturning(true)}>{t('pos:sale.return')}</Button>
          </Can>
        ) : null}
        {s.canUndo ? (
          <Can permission="pos.delete">
            <ReasonAction label={t('pos:sale.undo')} body={t('pos:sale.undoBody')} onSubmit={(reason) => undo.mutateAsync(reason)} />
          </Can>
        ) : null}
        <Can permission="sales.view">
          <Link className="text-sm text-primary hover:underline" to={s.kind === 'sale' ? `/sales/invoices/${s.documentId}` : `/sales/credit-notes/${s.documentId}`}>
            {t('pos:sale.openDocument')}
          </Link>
        </Can>
      </div>
      <Receipt sale={s} />
      <Drawer open={returning} onOpenChange={setReturning} title={t('pos:sale.return')} description={t('pos:sale.returnBody')}>
        <ReturnForm
          sale={s}
          onCancel={() => setReturning(false)}
          onSubmit={async (body) => {
            const made = await takeBack.mutateAsync(body);
            toast({ tone: 'success', title: t('common:record.saved') });
            setReturning(false);
            navigate(`/pos/sales/${made.id}`);
          }}
        />
      </Drawer>
    </div>
  );
}
