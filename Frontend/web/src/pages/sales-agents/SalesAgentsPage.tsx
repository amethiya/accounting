import { agentBody } from '@books/shared';
import type { AgentView } from '@books/shared';
import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';

import { INVOICES_PATH, useSalesAgents, useSalesDefaults } from '../../entities/sales-document/index.js';
import { createSalesAgent, updateSalesAgent } from '../../shared/api/salesAgents.js';
import { useModuleMutation } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useSalesTranslation } from '../../shared/i18n/index.js';
import { formatPercent } from '../../shared/lib/money.js';
import { ApiErrorState, Button, Can, Drawer, PlainTable, Form, SearchInput, SectionCard, Skeleton, StatusChip, col, toast } from '../../shared/ui/index.js';

function AgentForm({ agent, onDone }: { agent: AgentView | null; onDone: () => void }) {
  const { t } = useSalesTranslation();
  const save = useModuleMutation((body: Parameters<typeof createSalesAgent>[0]) => (agent ? updateSalesAgent(agent.id, body, agent.version) : createSalesAgent(body)));
  return (
    <Form
      schema={agentBody}
      initialValues={{
        name: agent?.name ?? '',
        phone: agent?.phone ?? '',
        email: agent?.email ?? '',
        commissionPercent: agent?.commissionPercent ?? '',
        notes: agent?.notes ?? '',
        active: agent?.status !== 'inactive',
      }}
      toBody={({ active, ...v }) => ({ ...v, commissionPercent: v.commissionPercent.trim() || '0', status: active ? 'active' : 'inactive' })}
      onCancel={onDone}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('common:record.saved') });
        onDone();
      }}
      fields={[
        { name: 'name', label: t('sales:agents.name'), type: 'text', required: true, validation: { maxLength: 120 }, wide: true },
        { name: 'commissionPercent', label: t('sales:agents.usualCommission'), type: 'text', validation: { maxLength: 8 }, hint: t('sales:agents.usualCommissionHint') },
        { name: 'phone', label: t('sales:agents.phone'), type: 'text', validation: { maxLength: 20 } },
        { name: 'email', label: t('sales:agents.email'), type: 'text', validation: { maxLength: 254 } },
        { name: 'notes', label: t('sales:agents.notes'), type: 'textarea', validation: { maxLength: 500 } },
        ...(agent ? [{ name: 'active' as const, label: t('sales:agents.active'), type: 'checkbox' as const, hint: t('sales:agents.activeHint') }] : []),
      ]}
    />
  );
}

/** `/sales/agents`: the people who bring sales, and their usual commission. */
export function SalesAgentsPage() {
  const { t } = useSalesTranslation();
  const canEdit = usePermission('sales.edit');
  const canCreate = usePermission('sales.create');
  const [url, setUrl] = useSearchParams();
  const [editing, setEditing] = useState<AgentView | null>(null);
  const [search, setSearch] = useState('');
  const defaults = useSalesDefaults();
  const enabled = defaults.data?.features.salesAgents === true;
  const agents = useSalesAgents(enabled);
  const adding = canCreate && url.get('new') === '1';
  if (defaults.isLoading) return <Skeleton className="h-40 w-full" />;
  if (!enabled) return <Navigate to={INVOICES_PATH} replace />;
  if (agents.isError) return <ApiErrorState error={agents.error} onRetry={() => void agents.refetch()} what={t('sales:agents.title')} />;
  const close = () => {
    setEditing(null);
    setUrl({}, { replace: true });
  };
  const wanted = search.trim().toLocaleLowerCase();
  const rows = (agents.data ?? []).filter((a) => a.name.toLocaleLowerCase().includes(wanted) || (a.phone ?? '').includes(wanted));
  return (
    <SectionCard
      title={t('sales:agents.list')}
      actions={
        <Can permission="reports.view">
          <Button asChild variant="outline">
            <Link to="/reports/agent-summary">{t('sales:agents.report')}</Link>
          </Button>
        </Can>
      }
    >
      <div className="flex flex-col gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder={t('sales:agents.search')} aria-label={t('sales:agents.search')} className="max-w-sm" />
        <PlainTable<AgentView>
          tableId="sales.agents"
          rows={rows}
          loading={agents.isLoading}
          emptyTitle={t(wanted ? 'sales:agents.noMatch' : 'sales:agents.empty')}
          {...(wanted ? {} : { emptyBody: t('sales:agents.body') })}
          getRowId={(a) => a.id}
          {...(canEdit ? { onRowClick: setEditing } : {})}
          columns={[
            col('name', t('sales:agents.name'), (a) => a.name, { mobile: 'title' }),
            col('phone', t('sales:agents.phone'), (a) => a.phone ?? '—'),
            col('commission', t('sales:agents.usualCommission'), (a) => formatPercent(a.commissionPercent), { kind: 'number' }),
            col('invoices', t('sales:agents.invoices'), (a) => a.invoiceCount, { kind: 'number' }),
            col('status', t('sales:agents.status'), (a) => <StatusChip tone={a.status === 'active' ? 'success' : 'neutral'}>{t(`sales:agents.statusOf.${a.status}`)}</StatusChip>),
          ]}
        />
      </div>
      <Drawer open={adding || editing !== null} onOpenChange={(open) => (open ? undefined : close())} title={t(editing ? 'sales:agents.edit' : 'sales:agents.add')}>
        <AgentForm key={editing?.id ?? 'new'} agent={editing} onDone={close} />
      </Drawer>
    </SectionCard>
  );
}
