import type { AgentBody, AgentListQuery, AgentView, SetInvoiceAgentBody, UpdateAgentBody } from '@books/shared';

import * as repo from './sales.agents.repository.js';
import * as documents from './sales.documents.repository.js';
import * as core from './sales.documents.service.js';
import { INVOICE_SPEC } from './sales.invoices.service.js';
import type { SalesCtx } from './sales.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as settingsService from '../settings/settings.service.js';

/**
 * Agents and brokers. A sales document names at most one agent and keeps the commission agreed for that sale, so a
 * later change to the agent's usual rate never rewrites old sales. An agent is switched off, never deleted.
 */
const FEATURE = 'sales_agents';

async function assertFeature(ctx: SalesCtx): Promise<void> {
  if (!(await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, FEATURE))) throw new AppError('SALES_FEATURE_DISABLED', { feature: FEATURE });
}

/** Two agents of one company cannot share a name: the reports and the picker show nothing else. */
async function uniqueName<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (err) {
    if ((err as { code?: string }).code === '23505') {
      throw new AppError('SALES_AGENT_NAME_TAKEN', undefined, { fieldIssues: { name: [{ code: 'ALREADY_EXISTS' }] }, cause: err });
    }
    throw err;
  }
}

async function audit(ctx: SalesCtx, action: string, id: string, b: AgentBody): Promise<void> {
  await recordOn(
    ctx.client,
    {
      action,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'sales_agent',
      entityId: id,
      summary: { name: b.name, commissionPercent: b.commissionPercent, status: b.status },
    },
    { userId: ctx.actor.userId, ...(ctx.actor.ip ? { ip: ctx.actor.ip } : {}), ...(ctx.actor.requestId ? { requestId: ctx.actor.requestId } : {}) },
  );
}

export const list = async (ctx: SalesCtx, query: AgentListQuery): Promise<{ data: AgentView[] }> => ({ data: await repo.listAgents(ctx.client, ctx.companyId, query) });

async function viewOf(ctx: SalesCtx, id: string): Promise<AgentView> {
  const agent = (await repo.listAgents(ctx.client, ctx.companyId, {})).find((a) => a.id === id);
  if (!agent) throw new AppError('SALES_AGENT_NOT_FOUND');
  return agent;
}

export async function create(ctx: SalesCtx, body: AgentBody): Promise<AgentView> {
  await assertFeature(ctx);
  const id = await uniqueName(() => repo.insertAgent(ctx.client, ctx.companyId, ctx.actor.userId, body));
  await audit(ctx, AUDIT_ACTIONS.SALES_AGENT_CREATED, id, body);
  return viewOf(ctx, id);
}

export async function update(ctx: SalesCtx, id: string, body: UpdateAgentBody): Promise<AgentView> {
  await assertFeature(ctx);
  const current = await repo.findAgent(ctx.client, ctx.companyId, id, true);
  if (!current) throw new AppError('SALES_AGENT_NOT_FOUND');
  if (current.version !== body.expectedVersion) throw new AppError('SALES_VERSION_CONFLICT', { expected: body.expectedVersion, current: current.version });
  await uniqueName(() => repo.updateAgent(ctx.client, ctx.companyId, ctx.actor.userId, id, body));
  await audit(ctx, AUDIT_ACTIONS.SALES_AGENT_UPDATED, id, body);
  return viewOf(ctx, id);
}

/** Names, changes or takes off the agent of a POSTED invoice. A draft carries its agent through the ordinary save. */
export async function setInvoiceAgent(ctx: SalesCtx, id: string, body: SetInvoiceAgentBody): Promise<void> {
  await assertFeature(ctx);
  const header = await core.lockDocument(ctx, INVOICE_SPEC, id);
  core.assertState(header, 'posted', 'updated', body.expectedVersion);
  const agent = body.agentId ? await repo.findAgent(ctx.client, ctx.companyId, body.agentId) : null;
  if (body.agentId && !agent) throw new AppError('SALES_AGENT_NOT_FOUND');
  const rate = agent ? (body.agentCommissionPercent ?? agent.commissionPercent) : null;
  await documents.updateHeader(ctx.client, ctx.companyId, id, { agentId: agent?.id ?? null, agentCommissionPercent: rate }, ctx.actor.userId);
  await core.audit(ctx, 'agent_set', header, (await documents.listLines(ctx.client, ctx.companyId, id)).length, {
    agentId: agent?.id ?? null,
    agentCommissionPercent: rate,
    previousAgentId: header.agentId,
    previousCommissionPercent: header.agentCommissionPercent,
  });
}
