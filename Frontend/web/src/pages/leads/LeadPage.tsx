import { leadActivityBody, leadConvertBody, leadStageMoveBody } from '@books/shared';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { LeadForm } from './LeadForm.js';
import { PartySelect, StateSelect } from '../../entities/party/index.js';
import type { PartyOption } from '../../entities/party/index.js';
import { addLeadActivity, convertLead, finishFollowUp, getLead, listLeadStages, moveLead, updateLead } from '../../shared/api/crm.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useLeadsTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { formatQuantity } from '../../shared/lib/quantity.js';
import { ApiErrorState, Button, Can, DescriptionList, Drawer, EmptyState, Form, PageSkeleton, SectionCard, StatusChip, toast } from '../../shared/ui/index.js';

type Panel = 'edit' | 'stage' | 'convert' | 'activity' | null;

/** `/leads/list/:id`: one lead, everything said so far, and the next step. */
export function LeadPage() {
  const { t } = useLeadsTranslation();
  const { id = '' } = useParams();
  const canQuote = usePermission('sales.create');
  const query = useModuleQuery(['leads', 'one', id], (signal) => getLead(id, signal));
  const stages = useModuleQuery(['leads', 'stages'], listLeadStages);
  const [panel, setPanel] = useState<Panel>(null);
  const close = () => setPanel(null);
  const save = useModuleMutation((body: Parameters<typeof updateLead>[1]) => updateLead(id, body));
  const move = useModuleMutation((body: Parameters<typeof moveLead>[1]) => moveLead(id, body));
  const convert = useModuleMutation((body: Parameters<typeof convertLead>[1]) => convertLead(id, body));
  const addActivity = useModuleMutation((body: Parameters<typeof addLeadActivity>[1]) => addLeadActivity(id, body));
  const finish = useModuleMutation(finishFollowUp);

  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('leads:what')} />;
  const lead = query.data;
  if (!lead) return <PageSkeleton variant="detail" />;
  const done = (title = t('common:record.saved')) => {
    toast({ tone: 'success', title });
    close();
  };
  const lostStage = stages.data?.data.find((s) => s.kind === 'lost')?.id;

  return (
    <div className="flex flex-col gap-4">
      <Link to="/leads/list" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('leads:detail.back')}
      </Link>
      <SectionCard
        title={lead.name}
        description={lead.code}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={lead.stage.kind === 'won' ? 'success' : lead.stage.kind === 'lost' ? 'neutral' : 'info'}>{lead.stage.name}</StatusChip>
            <Can permission="crm.edit">
              <Button variant="secondary" onClick={() => setPanel('edit')}>
                {t('leads:detail.edit')}
              </Button>
              <Button variant="secondary" onClick={() => setPanel('stage')}>
                {t('leads:detail.move')}
              </Button>
              {lead.customer ? null : <Button onClick={() => setPanel('convert')}>{t('leads:convert.action')}</Button>}
            </Can>
          </div>
        }
      >
        <DescriptionList
          items={[
            { label: t('leads:field.contactName'), value: lead.contactName ?? '—' },
            { label: t('leads:field.phone'), value: lead.phone ? <a className="text-primary hover:underline" href={`tel:${lead.phone}`}>{lead.phone}</a> : '—' },
            { label: t('leads:field.email'), value: lead.email ? <a className="text-primary hover:underline" href={`mailto:${lead.email}`}>{lead.email}</a> : '—' },
            { label: t('leads:field.city'), value: lead.city ?? '—' },
            { label: t('leads:field.source'), value: t(`leads:source.${lead.source}`) },
            { label: t('leads:field.owner'), value: lead.owner?.name ?? '—' },
            { label: t('leads:field.expectedValue'), value: formatMoney(lead.expectedValue) },
            { label: t('leads:field.expectedOn'), value: lead.expectedOn ? formatDate(lead.expectedOn) : '—' },
            ...(lead.items.length > 0 ? [{ label: t('leads:field.items'), value: lead.items.map((i) => `${i.item.name} × ${formatQuantity(i.quantity)}`).join(', ') }] : []),
            ...(lead.customer ? [{ label: t('leads:field.customer'), value: lead.customer.name }] : []),
            ...(lead.quotationId
              ? [
                  {
                    label: t('leads:detail.quotation'),
                    value: (
                      <Link className="text-primary hover:underline" to={`/sales/quotations/${lead.quotationId}`}>
                        {t('leads:detail.quotation')}
                      </Link>
                    ),
                  },
                ]
              : []),
            ...(lead.lostReason ? [{ label: t('leads:field.lostReason'), value: lead.lostReason }] : []),
            ...(lead.notes ? [{ label: t('leads:field.notes'), value: lead.notes }] : []),
          ]}
        />
      </SectionCard>
      <SectionCard
        title={t('leads:detail.activity')}
        actions={
          <Can permission="crm.edit">
            <Button variant="secondary" onClick={() => setPanel('activity')}>
              {t('leads:detail.addActivity')}
            </Button>
          </Can>
        }
      >
        {lead.activities.length === 0 ? (
          <EmptyState title={t('leads:detail.noActivity')} />
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {lead.activities.map((a) => (
              <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusChip tone={a.kind === 'follow_up' && !a.doneAt ? 'warning' : 'neutral'}>{t(`leads:activityKind.${a.kind}`)}</StatusChip>
                    {a.dueOn ? <span className="text-sm text-text-muted">{formatDate(a.dueOn)}</span> : null}
                  </div>
                  <p className="whitespace-pre-line text-sm text-text">{a.note}</p>
                  <span className="text-xs text-text-subtle">{t('leads:detail.by', { name: a.by ?? '—', date: formatDate(a.createdAt.slice(0, 10)) })}</span>
                </div>
                {a.dueOn && !a.doneAt ? (
                  <Can permission="crm.edit">
                    <Button size="sm" variant="secondary" onClick={() => void finish.mutateAsync(a.id)}>
                      {t('leads:detail.done')}
                    </Button>
                  </Can>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
      <SectionCard title={t('leads:detail.history')}>
        <ul className="flex flex-col gap-2 text-sm">
          {lead.stageHistory.map((h) => (
            <li key={h.id} className="flex flex-wrap justify-between gap-2">
              <span className="text-text">{h.to}</span>
              <span className="text-text-subtle">{t('leads:detail.by', { name: h.by ?? '—', date: formatDate(h.at.slice(0, 10)) })}</span>
            </li>
          ))}
        </ul>
      </SectionCard>

      <Drawer open={panel === 'edit'} onOpenChange={(o) => (o ? undefined : close())} size="lg" title={t('leads:detail.edit')}>
        <LeadForm
          lead={lead}
          onCancel={close}
          onSubmit={async (body) => {
            await save.mutateAsync({ ...body, version: lead.version });
            done();
          }}
        />
      </Drawer>
      <Drawer open={panel === 'stage'} onOpenChange={(o) => (o ? undefined : close())} title={t('leads:detail.move')}>
        <Form
          columns={1}
          schema={leadStageMoveBody}
          initialValues={{ stageId: lead.stage.id, lostReason: lead.lostReason ?? '', version: lead.version }}
          onCancel={close}
          onSubmit={async (body) => {
            await move.mutateAsync(body);
            done();
          }}
          fields={[
            {
              name: 'stageId',
              label: t('leads:field.stage'),
              type: 'select',
              required: true,
              options: (stages.data?.data ?? []).filter((s) => s.active || s.id === lead.stage.id).map((s) => ({ value: s.id, label: s.name })),
            },
            { name: 'lostReason', label: t('leads:field.lostReason'), type: 'textarea', required: true, validation: { maxLength: 300 }, show: (v) => v.stageId === lostStage },
          ]}
        />
      </Drawer>
      <Drawer open={panel === 'convert'} onOpenChange={(o) => (o ? undefined : close())} title={t('leads:convert.title')} description={t('leads:convert.body')}>
        <Form
          columns={1}
          schema={leadConvertBody}
          initialValues={{ customerId: null as PartyOption | null, stateCode: '', gstin: '', quotation: canQuote && lead.items.length > 0, version: lead.version }}
          derive={(patch, v) => (typeof patch.gstin === 'string' && patch.gstin.length === 15 && v.stateCode === '' ? { ...patch, stateCode: patch.gstin.slice(0, 2) } : patch)}
          submitLabel={t('leads:convert.action')}
          onCancel={close}
          onSubmit={async (body) => {
            await convert.mutateAsync(body);
            done(t('leads:convert.done'));
          }}
          fields={[
            {
              name: 'customerId',
              label: t('leads:convert.existing'),
              hint: t('leads:convert.existingHint'),
              type: 'custom',
              render: ({ value, onChange }) => <PartySelect type="customer" value={value as PartyOption | null} onChange={onChange} />,
            },
            { name: 'gstin', label: t('leads:convert.gstin'), type: 'text', validation: { maxLength: 15 }, show: (v) => v.customerId === null },
            {
              name: 'stateCode',
              label: t('common:record.state'),
              type: 'custom',
              required: true,
              show: (v) => v.customerId === null,
              render: ({ value, onChange }) => <StateSelect value={value as string} onChange={onChange} />,
            },
            { name: 'quotation', label: t('leads:convert.quotation'), type: 'checkbox', show: () => canQuote && lead.items.length > 0 },
          ]}
        />
      </Drawer>
      <Drawer open={panel === 'activity'} onOpenChange={(o) => (o ? undefined : close())} title={t('leads:detail.activity')}>
        <Form
          columns={1}
          schema={leadActivityBody}
          initialValues={{ kind: 'call' as string, note: '', dueOn: '' }}
          derive={(patch) => (patch.kind === undefined ? patch : { ...patch, dueOn: patch.kind === 'follow_up' ? todayIso() : '' })}
          onCancel={close}
          onSubmit={async (body) => {
            await addActivity.mutateAsync(body);
            done();
          }}
          fields={[
            {
              name: 'kind',
              label: t('leads:detail.kind'),
              type: 'select',
              required: true,
              options: (['call', 'follow_up', 'meeting', 'message', 'note'] as const).map((k) => ({ value: k, label: t(`leads:activityKind.${k}`) })),
            },
            { name: 'dueOn', label: t('leads:detail.dueOn'), type: 'date', required: true, show: (v) => v.kind === 'follow_up' },
            { name: 'note', label: t('leads:detail.note'), type: 'textarea', required: true },
          ]}
        />
      </Drawer>
    </div>
  );
}
