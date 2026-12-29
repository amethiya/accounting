import type { ProjectDetail, ProjectEntryView } from '@books/shared';
import { ChartNoAxesColumnIncreasing, Clock, Receipt, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { EntryPicker } from './EntryPicker.js';
import { InvoiceForm } from './InvoiceForm.js';
import { ProjectForm } from './ProjectForm.js';
import { TimeForm } from './TimeForm.js';
import { addProjectEntry, getProject, invoiceProject, removeProjectEntry, updateProject } from '../../shared/api/projects.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useProjectsTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity, subMoney, sumMoney } from '../../shared/lib/money.js';
import { ApiErrorState, BackLink, Button, Can, ConfirmAction, DescriptionList, Drawer, PageSkeleton, PlainTable, SectionCard, StatCard, StatusChip, VoucherLink, col, toast } from '../../shared/ui/index.js';

interface PlanRow {
  id: string;
  label: string;
  planned: string;
  actual: string;
  left: string;
  over: boolean;
}

function planRows(p: ProjectDetail, labels: { cost: string; hours: string }): PlanRow[] {
  const rows: PlanRow[] = [];
  if (p.budgetCost && p.figures) {
    const spent = sumMoney([p.figures.costs, p.figures.timeCost]);
    const left = subMoney(p.budgetCost, spent);
    rows.push({ id: 'cost', label: labels.cost, planned: formatMoney(p.budgetCost), actual: formatMoney(spent), left: formatMoney(left), over: left.startsWith('-') });
  }
  if (p.budgetHours) {
    const left = Number(p.budgetHours) - Number(p.hours);
    rows.push({ id: 'hours', label: labels.hours, planned: formatQuantity(p.budgetHours), actual: formatQuantity(p.hours), left: formatQuantity(left.toFixed(2)), over: left < 0 });
  }
  return rows;
}

/** `/projects/list/:id`: one job, its money, plan and entries. */
export function ProjectPage() {
  const { t } = useProjectsTranslation();
  const navigate = useNavigate();
  const { id = '' } = useParams();
  const canBill = usePermission('sales.create');
  const query = useModuleQuery(['projects', 'one', id], (signal) => getProject(id, signal));
  const [panel, setPanel] = useState<'edit' | 'entry' | 'invoice' | 'time' | null>(null);
  const close = () => setPanel(null);
  const update = useModuleMutation((body: Parameters<typeof updateProject>[1]) => updateProject(id, body));
  const addEntry = useModuleMutation((body: Parameters<typeof addProjectEntry>[1]) => addProjectEntry(id, body));
  const removeEntry = useModuleMutation(removeProjectEntry);
  const invoice = useModuleMutation((body: Parameters<typeof invoiceProject>[1]) => invoiceProject(id, body));

  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('projects:what')} />;
  const p = query.data;
  if (!p) return <PageSkeleton variant="detail" />;
  const saved = () => {
    toast({ tone: 'success', title: t('common:record.saved') });
    close();
  };
  const open = p.status !== 'done';
  const plan = planRows(p, { cost: t('projects:detail.costLine'), hours: t('projects:detail.hoursLine') });
  const amount = (v: string | null) => (v === null ? '—' : formatMoney(v));

  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/projects/list">{t('projects:detail.back')}</BackLink>
      <SectionCard
        title={p.name}
        description={p.code}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={open ? 'info' : 'success'}>{t(`projects:status.${p.status}`)}</StatusChip>
            <Can permission="projects.edit">
              <Button variant="secondary" onClick={() => setPanel('edit')}>
                {t('projects:detail.edit')}
              </Button>
            </Can>
            {open ? (
              <Can permission="projects.create">
                <Button variant="secondary" onClick={() => setPanel('time')}>
                  {t('projects:time.log')}
                </Button>
              </Can>
            ) : null}
            {canBill && p.customer ? (
              <Can permission="projects.edit">
                <Button onClick={() => setPanel('invoice')}>{t('projects:invoice.action')}</Button>
              </Can>
            ) : null}
          </div>
        }
      >
        <DescriptionList
          items={[
            { label: t('projects:field.customer'), value: p.customer?.name ?? '—' },
            { label: t('projects:field.billing'), value: t(`projects:billing.${p.billing}`) },
            ...(p.contractValue ? [{ label: t('projects:field.contractValue'), value: formatMoney(p.contractValue) }] : []),
            ...(p.startOn ? [{ label: t('projects:field.startOn'), value: formatDate(p.startOn) }] : []),
            ...(p.endOn ? [{ label: t('projects:field.endOn'), value: formatDate(p.endOn) }] : []),
            { label: t('projects:field.hours'), value: formatQuantity(p.hours) },
            { label: t('projects:field.unbilled'), value: formatMoney(p.unbilled) },
            ...(p.notes ? [{ label: t('projects:field.notes'), value: p.notes }] : []),
          ]}
        />
      </SectionCard>
      {p.figures ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard tone="success" icon={TrendingUp} label={t('projects:detail.revenue')} value={formatMoney(p.figures.revenue)} />
          <StatCard tone="warning" icon={Receipt} label={t('projects:detail.costs')} value={formatMoney(p.figures.costs)} />
          <StatCard tone="info" icon={Clock} label={t('projects:detail.timeCost')} value={formatMoney(p.figures.timeCost)} />
          <StatCard tone="primary" icon={ChartNoAxesColumnIncreasing} label={t('projects:detail.profit')} value={formatMoney(p.figures.profit)} />
        </div>
      ) : null}
      {plan.length > 0 ? (
        <SectionCard title={t('projects:detail.plan')}>
          <PlainTable<PlanRow>
            tableId="projects.plan"
            rows={plan}
            emptyTitle=""
            columns={[
              col('label', t('projects:detail.plan'), (r) => r.label, { mobile: 'title' }),
              col('planned', t('projects:detail.planned'), (r) => r.planned, { kind: 'number' }),
              col('actual', t('projects:detail.actual'), (r) => r.actual, { kind: 'number' }),
              col('left', t('projects:detail.left'), (r) => (r.over ? <StatusChip tone="danger">{t('projects:report.overBudget')}</StatusChip> : r.left), { kind: 'number' }),
            ]}
          />
        </SectionCard>
      ) : null}
      <SectionCard
        title={t('projects:entries.title')}
        description={t('projects:entries.body')}
        actions={
          open && p.figures ? (
            <Can permission="projects.edit">
              <Button variant="secondary" onClick={() => setPanel('entry')}>
                {t('projects:entries.add')}
              </Button>
            </Can>
          ) : null
        }
      >
        <PlainTable<ProjectEntryView>
          tableId="projects.entries"
          rows={p.entries}
          emptyTitle={t('projects:entries.empty')}
          columns={[
            col(
              'number',
              t('projects:entries.number'),
              (r) =>
                r.voucher ? (
                  <span className="flex flex-col">
                    {r.voucher.number}
                    <VoucherLink id={r.voucher.id} />
                  </span>
                ) : (
                  <Link className="text-primary hover:underline" to={`/sales/invoices/${r.invoiceId ?? ''}`}>
                    {t('projects:entries.draft')}
                  </Link>
                ),
              { mobile: 'title' },
            ),
            col('date', t('projects:field.date'), (r) => (r.voucher ? formatDate(r.voucher.date) : '—'), { kind: 'date' }),
            col('details', t('projects:entries.details'), (r) => r.voucher?.narration ?? '—'),
            col('share', t('projects:entries.share'), (r) => r.share, { kind: 'number' }),
            col('income', t('projects:entries.income'), (r) => amount(r.income), { kind: 'money' }),
            col('expense', t('projects:entries.expense'), (r) => amount(r.expense), { kind: 'money' }),
            col('remove', t('common:record.actions'), (r) => (
              <Can permission="projects.edit">
                <ConfirmAction size="sm" variant="ghost" label={t('projects:entries.remove')} body={t('projects:entries.removeBody')} onConfirm={() => removeEntry.mutateAsync(r.id)} />
              </Can>
            )),
          ]}
        />
      </SectionCard>

      <Drawer open={panel === 'edit'} onOpenChange={(o) => (o ? undefined : close())} size="lg" title={t('projects:detail.edit')}>
        <ProjectForm
          project={p}
          onCancel={close}
          onSubmit={async (body) => {
            await update.mutateAsync({ ...body, version: p.version });
            saved();
          }}
        />
      </Drawer>
      <Drawer open={panel === 'time'} onOpenChange={(o) => (o ? undefined : close())} title={t('projects:time.log')}>
        <TimeForm project={p} onDone={saved} onCancel={close} />
      </Drawer>
      <Drawer open={panel === 'entry'} onOpenChange={(o) => (o ? undefined : close())} size="lg" title={t('projects:entries.add')}>
        <EntryPicker
          onPick={async (body) => {
            await addEntry.mutateAsync(body);
            saved();
          }}
        />
      </Drawer>
      <Drawer open={panel === 'invoice'} onOpenChange={(o) => (o ? undefined : close())} size="lg" title={t('projects:invoice.action')}>
        <InvoiceForm
          project={p}
          onCancel={close}
          onSubmit={async (body) => {
            const { invoiceId } = await invoice.mutateAsync(body);
            toast({ tone: 'success', title: t('projects:invoice.made') });
            navigate(`/sales/invoices/${invoiceId}`);
          }}
        />
      </Drawer>
    </div>
  );
}
