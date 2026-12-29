import type { JobMoveView, JobOrderDetail, JobSide } from '@books/shared';
import { Factory, Package, Tag } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { JobOrderForm } from './JobOrderForm.js';
import { JOB_TONE } from './JobOrdersPage.js';
import { GoodsForm, JobFinishForm } from './StepForms.js';
import { cancelJobOrder, closeJobOrder, finishJobGoods, getJobOrder, moveJobGoods, undoJobMove, updateJobOrder } from '../../shared/api/job-work.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useJobWorkTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity } from '../../shared/lib/money.js';
import { ApiErrorState, BackLink, Button, Can, ConfirmAction, DescriptionList, Drawer, LotList, PageSkeleton, PlainTable, ReasonAction, SectionCard, StatCard, StatusChip, col, toast } from '../../shared/ui/index.js';

type GoodsKind = 'material' | 'return' | 'deliver';
type Panel = GoodsKind | 'edit' | 'finish';
const GOODS: readonly GoodsKind[] = ['material', 'return', 'deliver'];
const some = (quantity: string): boolean => Number(quantity) > 0;

/** One step in words: what moved, with batches, losses and the work charge. */
function StepLines({ move: m }: { move: JobMoveView }) {
  const { t } = useJobWorkTranslation();
  return (
    <ul className="flex flex-col gap-1">
      {m.lines.map((l) => (
        <li key={`${l.role}${l.item.id}`}>
          {`${m.kind === 'finish' ? `${t(`jobWork:role.${l.role}`)}: ` : ''}${l.item.name}, ${formatQuantity(l.quantity)} ${l.unit}`}
          {some(l.lost) ? <span className="text-text-muted">{` · ${t('jobWork:step.lost', { quantity: formatQuantity(l.lost) })}`}</span> : null}
          <LotList lots={l.lots} />
        </li>
      ))}
      {m.charge !== null && some(m.charge) ? <li className="text-text-muted">{t('jobWork:step.charge', { amount: formatMoney(m.charge) })}</li> : null}
      {m.reference ? <li className="text-text-muted">{t('jobWork:step.theirChallan', { number: m.reference })}</li> : null}
      {m.note ? <li className="text-text-muted">{m.note}</li> : null}
    </ul>
  );
}

/** `/job-work/orders/:id`: one job, where its material is, what came of it, and every step so far. */
export function JobOrderPage() {
  const { t } = useJobWorkTranslation();
  const { id = '' } = useParams();
  const query = useModuleQuery(['job-work', 'order', id], (signal) => getJobOrder(id, signal));
  const [panel, setPanel] = useState<Panel | null>(null);
  const close = () => setPanel(null);
  const update = useModuleMutation((body: Parameters<typeof updateJobOrder>[1]) => updateJobOrder(id, body));
  const cancel = useModuleMutation((body: Parameters<typeof cancelJobOrder>[1]) => cancelJobOrder(id, body));
  const finishEarly = useModuleMutation((version: number) => closeJobOrder(id, version));
  const move = useModuleMutation((body: Parameters<typeof moveJobGoods>[1]) => moveJobGoods(id, body));
  const finish = useModuleMutation((body: Parameters<typeof finishJobGoods>[1]) => finishJobGoods(id, body));
  const undo = useModuleMutation(({ moveId, reason }: { moveId: string; reason: string }) => undoJobMove(moveId, reason));

  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('jobWork:tab.orders')} />;
  const o = query.data;
  if (!o) return <PageSkeleton variant="detail" />;
  const open = o.status === 'planned' || o.status === 'in_progress';
  const anyOut = o.materials.some((m) => some(m.out));
  const canDeliver = o.side === 'received' && some(o.ready);
  const stepName = (side: JobSide, kind: JobMoveView['kind']) => (kind === 'deliver' ? t('jobWork:step.received.deliver.done') : t(`jobWork:step.${side}.${kind}.done`));
  const run = (work: Promise<unknown>) =>
    work.then(() => {
      toast({ tone: 'success', title: t('common:record.saved') });
      close();
    });
  const drawer = (name: Panel) => ({ open: panel === name, onOpenChange: (next: boolean) => (next ? undefined : close()) });
  const drawers = { edit: drawer('edit'), finish: drawer('finish') };

  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/job-work/orders">{t('jobWork:order.back')}</BackLink>
      <SectionCard
        title={o.party.name}
        description={`${o.code} · ${t(`jobWork:side.${o.side}`)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={JOB_TONE[o.status]}>{t(`jobWork:status.${o.status}`)}</StatusChip>
            {o.late ? <StatusChip tone="danger">{t('jobWork:order.late')}</StatusChip> : null}
            <Can permission="manufacturing.edit">
              {o.status === 'planned' ? (
                <>
                  <ReasonAction variant="ghost" label={t('jobWork:order.cancel')} onSubmit={(reason) => cancel.mutateAsync({ reason, version: o.version })} />
                  <Button variant="secondary" onClick={() => setPanel('edit')}>
                    {t('jobWork:order.edit')}
                  </Button>
                </>
              ) : null}
              {o.status === 'in_progress' && !anyOut && !canDeliver ? <ConfirmAction variant="secondary" label={t('jobWork:order.close')} body={t('jobWork:order.closeBody')} onConfirm={() => finishEarly.mutateAsync(o.version)} /> : null}
              {canDeliver ? <Button onClick={() => setPanel('deliver')}>{t('jobWork:step.received.deliver.action')}</Button> : null}
              {open && anyOut ? (
                <Button variant={canDeliver ? 'secondary' : 'primary'} onClick={() => setPanel('finish')}>
                  {t(`jobWork:step.${o.side}.finish.action`)}
                </Button>
              ) : null}
            </Can>
          </div>
        }
      >
        <DescriptionList
          items={[
            { label: t('jobWork:field.item'), value: o.item.name },
            { label: t('jobWork:field.finished'), value: `${t('jobWork:order.progress', { finished: formatQuantity(o.finished), total: formatQuantity(o.quantity) })} ${o.unit}` },
            ...(o.side === 'received' ? [{ label: t('jobWork:field.delivered'), value: `${formatQuantity(o.delivered)} ${o.unit}` }, { label: t('jobWork:field.ready'), value: `${formatQuantity(o.ready)} ${o.unit}` }] : []),
            ...(o.rate !== null && some(o.rate) ? [{ label: t('jobWork:field.rate'), value: formatMoney(o.rate) }] : []),
            ...(o.dueOn ? [{ label: t('jobWork:field.dueOn'), value: formatDate(o.dueOn) }] : []),
            ...(o.notes ? [{ label: t('jobWork:field.notes'), value: o.notes }] : []),
            ...(o.cancelReason ? [{ label: t('common:record.reason'), value: o.cancelReason }] : []),
          ]}
        />
      </SectionCard>
      {o.cost ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard tone="info" icon={Package} label={t('jobWork:cost.materials')} value={formatMoney(o.cost.materials)} />
          <StatCard tone="warning" icon={Factory} label={t('jobWork:cost.charge')} value={formatMoney(o.cost.charge)} />
          <StatCard tone="success" icon={Tag} label={t('jobWork:cost.perUnit')} value={o.cost.perUnit === null ? '—' : formatMoney(o.cost.perUnit)} />
        </div>
      ) : null}
      <SectionCard
        title={t('jobWork:material.title')}
        description={t(`jobWork:material.body.${o.side}`)}
        actions={
          open ? (
            <Can permission="manufacturing.edit">
              {anyOut ? (
                <Button variant="ghost" onClick={() => setPanel('return')}>
                  {t(`jobWork:step.${o.side}.return.action`)}
                </Button>
              ) : null}
              <Button variant={anyOut ? 'secondary' : 'primary'} onClick={() => setPanel('material')}>
                {t(`jobWork:step.${o.side}.material.action`)}
              </Button>
            </Can>
          ) : null
        }
      >
        <PlainTable<JobOrderDetail['materials'][number]>
          tableId="job-work.materials"
          rows={o.materials}
          getRowId={(m) => m.item.id}
          emptyTitle=""
          columns={[
            col('item', t('common:record.item'), (m) => m.item.name, { mobile: 'title' }),
            col('planned', t('jobWork:material.planned'), (m) => `${formatQuantity(m.planned)} ${m.unit}`, { kind: 'number' }),
            col('given', t(`jobWork:material.given.${o.side}`), (m) => formatQuantity(m.given), { kind: 'number' }),
            col('used', t('jobWork:field.used'), (m) => formatQuantity(m.used), { kind: 'number' }),
            col('lost', t('jobWork:field.lost'), (m) => formatQuantity(m.lost), { kind: 'number' }),
            col('returned', t(`jobWork:material.returned.${o.side}`), (m) => formatQuantity(m.returned), { kind: 'number' }),
            col('out', t(`jobWork:material.out.${o.side}`), (m) => (some(m.out) ? <StatusChip tone="warning">{formatQuantity(m.out)}</StatusChip> : formatQuantity(m.out)), { kind: 'number' }),
          ]}
        />
      </SectionCard>
      <SectionCard title={t('jobWork:step.title')}>
        <PlainTable<JobMoveView>
          tableId="job-work.steps"
          rows={o.moves}
          emptyTitle={t('jobWork:step.empty')}
          columns={[
            col('kind', t('jobWork:step.what'), (m) => stepName(o.side, m.kind), { mobile: 'title' }),
            col('date', t('jobWork:field.date'), (m) => formatDate(m.date), { kind: 'date' }),
            col('lines', t('jobWork:field.goods'), (m) => <StepLines move={m} />),
            col('challan', t('jobWork:field.challan'), (m) =>
              m.challanNumber ? (
                <Link className="text-primary hover:underline" to={`/job-work/challans/${m.id}`}>
                  {m.challanNumber}
                </Link>
              ) : (
                '—'
              ),
            ),
            col('undo', t('common:record.actions'), (m) =>
              m.latest && o.status !== 'cancelled' ? (
                <Can permission="manufacturing.delete">
                  <ReasonAction size="sm" variant="ghost" label={t('jobWork:step.undo')} body={t('jobWork:step.undoBody')} onSubmit={(reason) => undo.mutateAsync({ moveId: m.id, reason })} />
                </Can>
              ) : null,
            ),
          ]}
        />
      </SectionCard>

      <Drawer {...drawers.edit} size="lg" title={t('jobWork:order.edit')}>
        <JobOrderForm order={o} onCancel={close} onSubmit={(body) => run(update.mutateAsync({ ...body, version: o.version }))} />
      </Drawer>
      {GOODS.map((kind) => (
        <Drawer key={kind} {...drawer(kind)} size="lg" title={kind === 'deliver' ? t('jobWork:step.received.deliver.action') : t(`jobWork:step.${o.side}.${kind}.action`)} description={kind === 'deliver' ? t('jobWork:step.received.deliver.body') : t(`jobWork:step.${o.side}.${kind}.body`)}>
          <GoodsForm order={o} kind={kind} onCancel={close} onSubmit={(body) => run(move.mutateAsync(body))} />
        </Drawer>
      ))}
      <Drawer {...drawers.finish} size="lg" title={t(`jobWork:step.${o.side}.finish.action`)} description={t(`jobWork:step.${o.side}.finish.body`)}>
        <JobFinishForm order={o} onCancel={close} onSubmit={(body) => run(finish.mutateAsync(body))} />
      </Drawer>
    </div>
  );
}
