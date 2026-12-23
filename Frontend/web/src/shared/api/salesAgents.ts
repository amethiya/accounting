import { agentListResponse } from '@books/shared';
import type { AgentBody, AgentView, SalesDocumentDetail, SetInvoiceAgentBody } from '@books/shared';

import { assertAccountingShape } from './accounting.js';
import { apiFetch } from './client.js';

/** Agents and brokers of the active company, or of the review screen's client. */
export async function listSalesAgents(signal?: AbortSignal, companyId?: string): Promise<AgentView[]> {
  const raw = await apiFetch<{ data: AgentView[] }>('/sales/agents', { signal, ...(companyId ? { companyId } : {}) });
  assertAccountingShape('GET /sales/agents', agentListResponse, raw);
  return raw.data;
}

export const createSalesAgent = (body: AgentBody): Promise<AgentView> => apiFetch('/sales/agents', { method: 'POST', body });

export const updateSalesAgent = (id: string, body: AgentBody, expectedVersion: number): Promise<AgentView> =>
  apiFetch(`/sales/agents/${encodeURIComponent(id)}`, { method: 'PUT', body: { ...body, expectedVersion } });

/** Says who brought a sale that is already posted. */
export async function setInvoiceAgent(invoiceId: string, body: SetInvoiceAgentBody): Promise<SalesDocumentDetail> {
  const raw = await apiFetch<{ document: SalesDocumentDetail }>(`/sales/invoices/${encodeURIComponent(invoiceId)}/agent`, { method: 'PUT', body });
  return raw.document;
}
