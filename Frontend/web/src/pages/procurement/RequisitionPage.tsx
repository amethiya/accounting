import { requisitionOrderBody } from '@books/shared';
import type { RequisitionDetail } from '@books/shared';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { RequisitionForm } from './RequisitionForm.js';
import { REQUEST_TONE } from './RequisitionsPage.js';
import { PartySelect } from '../../entities/party/index.js';
import type { PartyOption } from '../../entities/party/index.js';
import { cancelRequisition, decideRequisition, getRequisition, orderRequisition, submitRequisition, updateRequisition } from '../../shared/api/procurement.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useProcurementTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity } from '../../shared/lib/money.js';
import { ApiErrorState, BackLink, Button, Can, Checkbox, ConfirmAction, DescriptionList, Drawer, Form, PageSkeleton, PlainTable, ReasonAction, SectionCard, StatusChip, col, toast } from '../../shared/ui/index.js';

type Line = RequisitionDetail['lines'][number];

/** `/procurement/requests/:id`: one request, from draft to purchase order. */
export function RequisitionPage() {
  const { t } = useProcurementTranslation();
  const navigate = useNavigate();
  const { id = '' } = useParams();
  const canOrder = usePermission('purchase.create');
  const query = useModuleQuery(['procurement', 'request', id], (signal) => getRequisition(id, signal));
  const [panel, setPanel] = useState<'edit' | 'order' | null>(null);
  const close = () => setPanel(null);
  const update = useModuleMutation((body: Parameters<typeof updateRequisition>[1]) => updateRequisition(id, body));
  const submit = useModuleMutation((version: number) => submitRequisition(id, version));
  const decide = useModuleMutation((body: Parameters<typeof decideRequisition>[1]) => decideRequisition(id, body));
  const cancel = useModuleMutation((body: Parameters<typeof cancelRequisition>[1]) => cancelRequisition(id, body));
  const order = useModuleMutation((body: Parameters<typeof orderRequisition>[1]) => orderRequisition(id, body));

  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('procurement:tab.requests')} />;
  const r = query.data;
  if (!r) return <PageSkeleton variant="detail" />;
  const waiting = r.lines.filter((l) => !l.order);

  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/procurement/requests">{t('procurement:request.back')}</BackLink>
      <SectionCard
        title={r.title}
        description={r.code}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={REQUEST_TONE[r.status]}>{t(`procurement:status.${r.status}`)}</StatusChip>
            {r.status === 'draft' || r.status === 'rejected' ? (
              <Can permission="procurement.edit">
                <Button variant="secondary" onClick={() => setPanel('edit')}>
                  {t('procurement:request.edit')}
                </Button>
              </Can>
            ) : null}
            {r.status === 'draft' ? (
              <Can permission="procurement.create">
                <ConfirmAction label={t('procurement:request.submit')} body={t('procurement:request.submitBody')} onConfirm={() => submit.mutateAsync(r.version)} />
              </Can>
            ) : null}
            {r.status === 'submitted' ? (
              <Can permission="procurement.approve">
                <ReasonAction label={t('procurement:request.reject')} onSubmit={(reason) => decide.mutateAsync({ approve: false, reason, version: r.version })} />
                <ConfirmAction label={t('procurement:request.approve')} body={t('procurement:request.approveBody')} onConfirm={() => decide.mutateAsync({ approve: true, reason: null, version: r.version })} />
              </Can>
            ) : null}
            {r.status === 'approved' && canOrder ? (
              <Can permission="procurement.edit">
                <Button onClick={() => setPanel('order')}>{t('procurement:request.order')}</Button>
              </Can>
            ) : null}
            {r.status !== 'cancelled' && waiting.length === r.lines.length ? (
              <Can permission="procurement.edit">
                <ReasonAction variant="ghost" label={t('procurement:request.cancel')} onSubmit={(reason) => cancel.mutateAsync({ reason, version: r.version })} />
              </Can>
            ) : null}
          </div>
        }
      >
        <DescriptionList
          items={[
            { label: t('procurement:field.requestedBy'), value: r.requestedBy.name },
            { label: t('procurement:field.date'), value: formatDate(r.createdAt.slice(0, 10)) },
            ...(r.neededBy ? [{ label: t('procurement:field.neededBy'), value: formatDate(r.neededBy) }] : []),
            ...(r.estimate === null ? [] : [{ label: t('procurement:field.estimate'), value: formatMoney(r.estimate) }]),
            ...(r.decision ? [{ label: t('procurement:request.decidedBy'), value: r.decision.by }] : []),
            ...(r.decision?.reason ? [{ label: t('common:record.reason'), value: r.decision.reason }] : []),
            ...(r.notes ? [{ label: t('procurement:field.notes'), value: r.notes }] : []),
          ]}
        />
      </SectionCard>
      <SectionCard title={t('procurement:request.items')}>
        <PlainTable<Line>
          tableId="procurement.request.lines"
          rows={r.lines}
          emptyTitle=""
          columns={[
            col('item', t('common:record.item'), (l) => l.item.name, { mobile: 'title' }),
            col('quantity', t('common:record.quantity'), (l) => `${formatQuantity(l.quantity)} ${l.unit}`, { kind: 'number' }),
            col('rate', t('procurement:field.price'), (l) => (l.rate === null ? '—' : formatMoney(l.rate)), { kind: 'money' }),
            col('note', t('procurement:field.note'), (l) => l.note ?? '—'),
            col('order', t('procurement:field.order'), (l) =>
              l.order ? (
                <Link className="text-primary hover:underline" to={`/purchase/orders/${l.order.id}`}>
                  {l.order.number ?? t('procurement:request.draftOrder')}
                </Link>
              ) : (
                '—'
              ),
            ),
          ]}
        />
      </SectionCard>
      <Drawer open={panel === 'edit'} onOpenChange={(o) => (o ? undefined : close())} size="lg" title={t('procurement:request.edit')}>
        <RequisitionForm
          request={r}
          onCancel={close}
          onSubmit={async (body) => {
            await update.mutateAsync({ ...body, version: r.version });
            toast({ tone: 'success', title: t('common:record.saved') });
            close();
          }}
        />
      </Drawer>
      <Drawer open={panel === 'order'} onOpenChange={(o) => (o ? undefined : close())} title={t('procurement:request.order')} description={t('procurement:request.orderBody')}>
        <Form
          columns={1}
          schema={requisitionOrderBody}
          initialValues={{ supplierId: null as PartyOption | null, lineIds: waiting.map((l) => l.id) }}
          submitLabel={t('procurement:request.order')}
          onCancel={close}
          onSubmit={async (body) => {
            const made = await order.mutateAsync(body);
            toast({ tone: 'success', title: t('procurement:request.ordered') });
            navigate(`/purchase/orders/${made.id}`);
          }}
          fields={[
            { name: 'supplierId', label: t('procurement:field.supplier'), type: 'custom', required: true, render: ({ value, onChange }) => <PartySelect type="supplier" value={value as PartyOption | null} onChange={onChange} /> },
          ]}
        >
          {({ values: v, set }) => (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-semibold text-text">{t('procurement:request.toOrder')}</legend>
              {waiting.map((l) => (
                <label key={l.id} className="flex items-center gap-3 rounded-md border border-border p-3 text-sm">
                  <Checkbox
                    checked={v.lineIds.includes(l.id)}
                    disabled={v.lineIds.length === 1 && v.lineIds[0] === l.id}
                    onChange={(e) => set({ lineIds: e.target.checked ? [...v.lineIds, l.id] : v.lineIds.filter((x) => x !== l.id) })}
                  />
                  <span className="flex-1">{l.item.name}</span>
                  <span className="num">{`${formatQuantity(l.quantity)} ${l.unit}`}</span>
                </label>
              ))}
            </fieldset>
          )}
        </Form>
      </Drawer>
    </div>
  );
}
