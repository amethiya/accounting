import type { AgentSalesRow, AgentSummaryRow } from '@books/shared';
import { useMemo } from 'react';

import { DocNumberCell } from './registerCells.js';
import { RegisterFrame } from './RegisterFrame.js';
import { useRegisterUrl } from './registerHooks.js';
import { ReportGate } from './ReportGate.js';
import { useRegisterRange } from './useRegisterRange.js';
import { useAgentSales, useAgentSummary } from '../../entities/report/index.js';
import { useSalesAgents } from '../../entities/sales-document/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatPercent } from '../../shared/lib/money.js';
import { EmptyState } from '../../shared/ui/index.js';
import { DrillLink, RegisterChoiceFilter, RegisterTable, layoutRows } from '../../widgets/register-table/index.js';
import type { RegisterColumn } from '../../widgets/register-table/index.js';

/** `/reports/agent-summary`: sales, returns and commission per agent. A name opens that agent's bills for the same dates. */
export function AgentSummaryPage() {
  return (
    <ReportGate reportKey="agent_summary">
      <AgentSummaryBody />
    </ReportGate>
  );
}

function AgentSummaryBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const u = useRegisterUrl();
  const { dateFrom, dateTo } = reg.range;
  const query = useAgentSummary({ ...reg.range, page: u.page, pageSize: u.pageSize }, reg.enabled);
  const columns = useMemo<RegisterColumn<AgentSummaryRow>[]>(
    () => [
      {
        key: 'name',
        header: t('registers.col.agent'),
        render: ({ data }) =>
          data.agentId ? (
            <DrillLink to={`/reports/agent-sales?${new URLSearchParams({ from: dateFrom, to: dateTo, agentId: data.agentId }).toString()}`} permission="reports.view">
              {data.name}
            </DrillLink>
          ) : (
            <span className="text-text-muted">{t('agentSummary.noAgent')}</span>
          ),
      },
      { key: 'invoiceCount', header: t('registers.col.invoiceCount'), kind: 'count' },
      { key: 'sales', header: t('registers.col.sales'), kind: 'money' },
      { key: 'returns', header: t('registers.col.returns'), kind: 'money' },
      { key: 'netSales', header: t('registers.col.netSales'), kind: 'money' },
      { key: 'commission', header: t('registers.col.commission'), kind: 'money' },
    ],
    [t, dateFrom, dateTo],
  );
  const rows = useMemo(() => layoutRows<AgentSummaryRow>(query.data?.data ?? [], (r) => r.agentId ?? 'none', undefined, undefined), [query.data]);
  return (
    <RegisterFrame reportKey="agent_summary" reg={reg} query={query} exportParams={{ ...reg.range }} summary={[]} filters={null}>
      {query.data ? (
        query.data.data.length === 0 ? (
          <EmptyState title={t('agentSummary.empty.title')} description={t('registers.empty.body')} />
        ) : (
          <RegisterTable<AgentSummaryRow>
            reportKey="agent_summary"
            caption={t('agentSummary.caption')}
            columns={columns}
            rows={rows}
            totals={query.data.totals}
            totalLabel={t('registers.total')}
            paging={query.data}
            onPageChange={u.onPageChange}
            onPageSizeChange={u.onPageSizeChange}
            note={t('agentSummary.note')}
          />
        )
      ) : null}
    </RegisterFrame>
  );
}

/** `/reports/agent-sales`: every bill an agent brought and every return against one, with the commission on each. */
export function AgentSalesPage() {
  return (
    <ReportGate reportKey="agent_sales">
      <AgentSalesBody />
    </ReportGate>
  );
}

function AgentSalesBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const u = useRegisterUrl();
  const agentId = u.choice('agentId');
  const agents = useSalesAgents(usePermission('sales.view')).data ?? [];
  const agentName = agents.find((a) => a.id === agentId)?.name;
  const params = { ...reg.range, ...(agentId ? { agentId } : {}) };
  const query = useAgentSales({ ...params, page: u.page, pageSize: u.pageSize }, reg.enabled);
  const columns = useMemo<RegisterColumn<AgentSalesRow>[]>(
    () => [
      {
        key: 'number',
        header: t('registers.col.documentNo'),
        render: ({ data }) => <DocNumberCell to={`/sales/${data.docType === 'credit_note' ? 'credit-notes' : 'invoices'}/${data.id}`} permission="sales.view" number={data.number} />,
      },
      { key: 'date', header: t('registers.col.date'), kind: 'date' },
      { key: 'agentName', header: t('registers.col.agent') },
      { key: 'customerName', header: t('registers.col.customer') },
      { key: 'taxable', header: t('registers.col.taxable'), kind: 'money' },
      { key: 'commissionPercent', header: t('registers.col.commissionPercent'), render: ({ data }) => <span className="num">{formatPercent(data.commissionPercent)}</span> },
      { key: 'commission', header: t('registers.col.commission'), kind: 'money' },
    ],
    [t],
  );
  const rows = useMemo(() => layoutRows<AgentSalesRow>(query.data?.data ?? [], (r) => r.id, undefined, undefined), [query.data]);
  return (
    <RegisterFrame
      reportKey="agent_sales"
      reg={reg}
      query={query}
      exportParams={params}
      summary={agentName ? [{ label: t('registers.col.agent'), value: agentName }] : []}
      filters={
        <RegisterChoiceFilter label={t('registers.col.agent')} value={agentId} allLabel={t('agentSales.allAgents')} options={agents.map((a) => ({ value: a.id, label: a.name }))} onChange={(v) => u.setChoice('agentId', v)} />
      }
    >
      {query.data ? (
        query.data.data.length === 0 ? (
          <EmptyState title={t('agentSales.empty.title')} description={t('registers.empty.body')} />
        ) : (
          <RegisterTable<AgentSalesRow>
            reportKey="agent_sales"
            caption={t('agentSales.caption')}
            columns={columns}
            rows={rows}
            totals={query.data.totals}
            totalLabel={t('registers.total')}
            paging={query.data}
            onPageChange={u.onPageChange}
            onPageSizeChange={u.onPageSizeChange}
            note={t('agentSales.note')}
          />
        )
      ) : null}
    </RegisterFrame>
  );
}
