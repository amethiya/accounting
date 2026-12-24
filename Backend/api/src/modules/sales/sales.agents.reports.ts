import type { AgentSalesQuery, AgentSalesResponse, AgentSummaryQuery, AgentSummaryResponse } from '@books/shared';

import { assertRegisterRange, envelope, metaOf, paging, type SalesReportCtx } from './sales.reports.service.js';

/**
 * Sales by agent. Posted invoices count for the agent they name; a posted credit note counts against the agent of the
 * invoice it was made from, at that invoice's rate. Commission is on the value before GST, rounded per document, so the
 * summary always equals the sum of the bills. Every total is a SQL SUM over NUMERIC.
 */
const BILLS = `
  WITH bills AS (
    SELECT d.id, d.doc_type::text AS doc_type, d.number, d.series_seq, d.date, d.customer_name, src.agent_id, COALESCE(src.agent_commission_percent, 0) AS percent,
           CASE WHEN d.doc_type = 'credit_note' THEN -d.taxable_total ELSE d.taxable_total END AS taxable
      FROM sales_documents d
      JOIN sales_documents src ON src.company_id = d.company_id AND src.id = COALESCE(d.original_invoice_id, d.id)
     WHERE d.company_id = $1 AND d.status = 'posted' AND d.doc_type IN ('sales_invoice', 'credit_note') AND d.date BETWEEN $2::date AND $3::date
  ), priced AS (SELECT b.*, round(b.taxable * b.percent / 100, 2) AS commission FROM bills b)`;

const FIGURES = `count(*) FILTER (WHERE p.doc_type = 'sales_invoice')::int AS "invoiceCount",
       COALESCE(sum(p.taxable) FILTER (WHERE p.doc_type = 'sales_invoice'), 0)::numeric(18,2)::text AS sales,
       COALESCE(-sum(p.taxable) FILTER (WHERE p.doc_type = 'credit_note'), 0)::numeric(18,2)::text AS returns,
       COALESCE(sum(p.taxable), 0)::numeric(18,2)::text AS "netSales",
       COALESCE(sum(p.commission), 0)::numeric(18,2)::text AS commission`;

export async function agentSummary(ctx: SalesReportCtx, q: AgentSummaryQuery): Promise<AgentSummaryResponse> {
  assertRegisterRange(q.dateFrom, q.dateTo);
  const range = [ctx.companyId, q.dateFrom, q.dateTo];
  const { limit, offset } = paging(q.page, q.pageSize);
  // Sales nobody brought come last, so the totals still match the sales register.
  const rows = await ctx.client.query<AgentSummaryResponse['data'][number]>(
    `${BILLS}
     SELECT p.agent_id AS "agentId", a.name, ${FIGURES}
       FROM priced p LEFT JOIN sales_agents a ON a.company_id = $1 AND a.id = p.agent_id
      GROUP BY p.agent_id, a.name
      ORDER BY (p.agent_id IS NULL), sum(p.taxable) DESC, a.name
      LIMIT $4 OFFSET $5`,
    [...range, limit, offset],
  );
  const totals = await ctx.client.query<AgentSummaryResponse['totals'] & { count: number }>(
    `${BILLS} SELECT count(DISTINCT COALESCE(p.agent_id::text, 'none'))::int AS count, ${FIGURES} FROM priced p`,
    range,
  );
  const { count, ...sums } = totals.rows[0]!;
  return { data: rows.rows, ...envelope(count, q.page, q.pageSize), totals: sums, meta: metaOf('agent_summary', q.dateFrom, q.dateTo) };
}

/** The bills behind the summary: every invoice an agent brought and every return against one. */
export async function agentSales(ctx: SalesReportCtx, q: AgentSalesQuery): Promise<AgentSalesResponse> {
  assertRegisterRange(q.dateFrom, q.dateTo);
  const args = [ctx.companyId, q.dateFrom, q.dateTo, q.agentId ?? null];
  const { limit, offset } = paging(q.page, q.pageSize);
  const from = `FROM priced p JOIN sales_agents a ON a.company_id = $1 AND a.id = p.agent_id WHERE ($4::uuid IS NULL OR p.agent_id = $4::uuid)`;
  const rows = await ctx.client.query<AgentSalesResponse['data'][number]>(
    `${BILLS}
     SELECT p.id, p.doc_type AS "docType", p.number, p.date::text AS date, p.customer_name AS "customerName", p.agent_id AS "agentId", a.name AS "agentName",
            p.taxable::text AS taxable, trim_scale(p.percent)::text AS "commissionPercent", p.commission::text AS commission
       ${from}
      ORDER BY p.date, p.series_seq, p.number, p.id
      LIMIT $5 OFFSET $6`,
    [...args, limit, offset],
  );
  const totals = await ctx.client.query<AgentSalesResponse['totals'] & { count: number }>(
    `${BILLS} SELECT count(*)::int AS count, COALESCE(sum(p.taxable), 0)::numeric(18,2)::text AS taxable, COALESCE(sum(p.commission), 0)::numeric(18,2)::text AS commission ${from}`,
    args,
  );
  const { count, ...sums } = totals.rows[0]!;
  return { data: rows.rows, ...envelope(count, q.page, q.pageSize), totals: sums, meta: metaOf('agent_sales', q.dateFrom, q.dateTo) };
}
