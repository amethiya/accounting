import type { ProductionMoveView, WorkOrderDetail } from '@books/shared';
import { ClipboardList, Hourglass, Package, Receipt, Tag } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { FinishForm, MaterialForm } from './StepForms.js';
import { WorkOrderForm } from './WorkOrderForm.js';
import { ORDER_TONE } from './WorkOrdersPage.js';
import { cancelWorkOrder, finishGoods, getWorkOrder, moveMaterials, undoProductionMove, updateWorkOrder } from '../../shared/api/manufacturing.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useManufacturingTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity } from '../../shared/lib/money.js';
import { ApiErrorState, BackLink, Button, Can, DescriptionList, Drawer, PageSkeleton, PlainTable, ReasonAction, SectionCard, StatCard, StatusChip, col, toast } from '../../shared/ui/index.js';

type Panel = 'edit' | 'issue' | 'return' | 'finish';

/** `/manufacturing/orders/:id`: one production run, its materials, cost and steps. */
export function WorkOrderPage() {
  const { t } = useManufacturingTranslation();
  const { id = '' } = useParams();
  const query = useModuleQuery(['manufacturing', 'order', id], (signal) => getWorkOrder(id, signal));
  const [panel, setPanel] = useState<Panel | null>(null);
  const close = () => setPanel(null);
  const update = useModuleMutation((body: Parameters<typeof updateWorkOrder>[1]) => updateWorkOrder(id, body));
  const cancel = useModuleMutation((body: Parameters<typeof cancelWorkOrder>[1]) => cancelWorkOrder(id, body));
  const move = useModuleMutation((body: Parameters<typeof moveMaterials>[1]) => moveMaterials(id, body));
  const finish = useModuleMutation((body: Parameters<typeof finishGoods>[1]) => finishGoods(id, body));
  const undo = useModuleMutation(({ moveId, reason }: { moveId: string; reason: string }) => undoProductionMove(moveId, reason));

  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('manufacturing:tab.orders')} />;
  const w = query.data;
  if (!w) return <PageSkeleton variant="detail" />;
  const open = w.status === 'planned' || w.status === 'in_progress';
  const drawer = (name: Panel) => ({ open: panel === name, onOpenChange: (o: boolean) => (o ? undefined : close()) });
  const drawers = { edit: drawer('edit'), issue: drawer('issue'), return: drawer('return'), finish: drawer('finish') };
  const run = (work: Promise<unknown>) =>
    work.then(() => {
      toast({ tone: 'success', title: t('common:record.saved') });
      close();
    });

  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/manufacturing/orders">{t('manufacturing:order.back')}</BackLink>
      <SectionCard
        title={w.item.name}
        description={w.code}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={ORDER_TONE[w.status]}>{t(`manufacturing:status.${w.status}`)}</StatusChip>
            {w.late ? <StatusChip tone="danger">{t('manufacturing:order.late')}</StatusChip> : null}
            <Can permission="manufacturing.edit">
              {w.status === 'planned' ? (
                <>
                  <ReasonAction variant="ghost" label={t('manufacturing:order.cancel')} onSubmit={(reason) => cancel.mutateAsync({ reason, version: w.version })} />
                  <Button variant="secondary" onClick={() => setPanel('edit')}>
                    {t('manufacturing:order.edit')}
                  </Button>
                </>
              ) : null}
              {open ? <Button onClick={() => setPanel('finish')}>{t('manufacturing:finish.action')}</Button> : null}
            </Can>
          </div>
        }
      >
        <DescriptionList
          items={[
            { label: t('manufacturing:field.quantity'), value: `${t('manufacturing:order.progress', { made: formatQuantity(w.made), total: formatQuantity(w.quantity) })} ${w.unit}` },
            ...(Number(w.scrapped) ? [{ label: t('manufacturing:field.scrapped'), value: formatQuantity(w.scrapped) }] : []),
            ...(w.dueOn ? [{ label: t('manufacturing:field.dueOn'), value: formatDate(w.dueOn) }] : []),
            ...(w.notes ? [{ label: t('manufacturing:field.notes'), value: w.notes }] : []),
            ...(w.cancelReason ? [{ label: t('common:record.reason'), value: w.cancelReason }] : []),
          ]}
        />
      </SectionCard>
      {w.cost ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard tone="info" icon={ClipboardList} label={t('manufacturing:order.plannedCost')} value={formatMoney(w.cost.planned)} />
          <StatCard tone="warning" icon={Package} label={t('manufacturing:order.materialCost')} value={formatMoney(w.cost.materials)} />
          <StatCard tone="warning" icon={Receipt} label={t('manufacturing:order.otherCost')} value={formatMoney(w.cost.extra)} />
          <StatCard tone="primary" icon={Hourglass} label={t('manufacturing:order.inProgress')} value={formatMoney(w.cost.inProgress)} />
          <StatCard tone="success" icon={Tag} label={t('manufacturing:field.unitCost')} value={w.cost.perUnit === null ? '—' : formatMoney(w.cost.perUnit)} />
        </div>
      ) : null}
      <SectionCard
        title={t('manufacturing:material.title')}
        actions={
          open ? (
            <Can permission="manufacturing.edit">
              {w.materials.some((m) => Number(m.used) > 0) ? (
                <Button variant="ghost" onClick={() => setPanel('return')}>
                  {t('manufacturing:material.return')}
                </Button>
              ) : null}
              <Button variant="secondary" onClick={() => setPanel('issue')}>
                {t('manufacturing:material.issue')}
              </Button>
            </Can>
          ) : null
        }
      >
        <PlainTable<WorkOrderDetail['materials'][number]>
          tableId="manufacturing.materials"
          rows={w.materials}
          getRowId={(m) => m.item.id}
          emptyTitle=""
          columns={[
            col('item', t('common:record.item'), (m) => m.item.name, { mobile: 'title' }),
            col('planned', t('manufacturing:material.planned'), (m) => `${formatQuantity(m.planned)} ${m.unit}`, { kind: 'number' }),
            col('used', t('manufacturing:material.used'), (m) => formatQuantity(m.used), { kind: 'number' }),
            col('onHand', t('manufacturing:material.onHand'), (m) => formatQuantity(m.onHand), { kind: 'number' }),
            col('short', t('manufacturing:material.short'), (m) =>
              Number(m.short) > 0 ? (
                <span className="flex flex-wrap items-center gap-2">
                  <StatusChip tone="warning">{formatQuantity(m.short)}</StatusChip>
                  {m.recipeId ? (
                    <Link className="text-sm text-primary hover:underline" to={`/manufacturing/recipes/${m.recipeId}`}>
                      {t('manufacturing:recipe.make')}
                    </Link>
                  ) : null}
                </span>
              ) : (
                '—'
              ),
            ),
          ]}
        />
      </SectionCard>
      <SectionCard title={t('manufacturing:step.title')}>
        <PlainTable<ProductionMoveView>
          tableId="manufacturing.steps"
          rows={w.moves}
          emptyTitle={t('manufacturing:step.empty')}
          columns={[
            col('kind', t('manufacturing:step.title'), (m) => t(`manufacturing:step.${m.kind}`), { mobile: 'title' }),
            col('date', t('manufacturing:field.date'), (m) => formatDate(m.date), { kind: 'date' }),
            col('lines', t('manufacturing:field.quantity'), (m) => (
              <ul>
                {m.lines.map((l) => (
                  <li key={l.item.id}>{`${l.item.name}: ${formatQuantity(l.quantity)} ${l.unit}${l.unitCost === null ? '' : ` · ${formatMoney(l.unitCost)}`}`}</li>
                ))}
                {Number(m.scrapped) ? <li className="text-text-muted">{t('manufacturing:step.failed', { count: Number(m.scrapped) })}</li> : null}
                {m.note ? <li className="text-text-muted">{m.note}</li> : null}
              </ul>
            )),
            col('undo', t('common:record.actions'), (m) =>
              m.latest ? (
                <Can permission="manufacturing.delete">
                  <ReasonAction size="sm" variant="ghost" label={t('manufacturing:step.undo')} body={t('manufacturing:step.undoBody')} onSubmit={(reason) => undo.mutateAsync({ moveId: m.id, reason })} />
                </Can>
              ) : null,
            ),
          ]}
        />
      </SectionCard>

      <Drawer {...drawers.edit} title={t('manufacturing:order.edit')}>
        <WorkOrderForm order={w} onCancel={close} onSubmit={(body) => run(update.mutateAsync({ ...body, version: w.version }))} />
      </Drawer>
      <Drawer {...drawers.issue} size="lg" title={t('manufacturing:material.issue')} description={t('manufacturing:material.issueBody')}>
        <MaterialForm order={w} kind="issue" onCancel={close} onSubmit={(body) => run(move.mutateAsync(body))} />
      </Drawer>
      <Drawer {...drawers.return} size="lg" title={t('manufacturing:material.return')} description={t('manufacturing:material.returnBody')}>
        <MaterialForm order={w} kind="return" onCancel={close} onSubmit={(body) => run(move.mutateAsync(body))} />
      </Drawer>
      <Drawer {...drawers.finish} size="lg" title={t('manufacturing:finish.action')} description={t('manufacturing:finish.body')}>
        <FinishForm order={w} onCancel={close} onSubmit={(body) => run(finish.mutateAsync(body))} />
      </Drawer>
    </div>
  );
}
