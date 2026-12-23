import type { LeadFollowUpView, LeadActivityBody, LeadBoard, LeadBody, LeadConvertBody, LeadDetail, LeadListQuery, LeadReport, LeadReportQuery, LeadStageBody, LeadStageMoveBody, LeadStageUpdateBody, LeadStageView, LeadUpdateBody } from '@books/shared';

import * as repo from './crm.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertRecordVersion, assertState, auditModule, fieldError, found, insertRow, money, nextCode, requirePermission, uniqueName, updateRow, type ModuleCtx } from '../../common/module-kit.js';
import { financialYearOf } from '../accounting/accounting.rules.js';
import * as accounting from '../accounting/accounting.service.js';
import * as masters from '../masters/masters.service.js';
import * as rbac from '../rbac/rbac.service.js';
import * as salesDocuments from '../sales/sales.documents.service.js';
import { QUOTATION_SPEC } from '../sales/sales.orders.service.js';

/**
 * Sales leads: the people who may buy, before they are customers. Nothing here posts. Winning a lead creates (or links)
 * the customer through Masters and, when asked, a draft quotation through Sales.
 */
const BOARD_LIMIT = 50;

async function stagesOf(ctx: ModuleCtx): Promise<LeadStageView[]> {
  await repo.ensureStages(ctx);
  return repo.listStages(ctx);
}

// ------------------------------------------------------------------ stages

export const listStages = async (ctx: ModuleCtx) => ({ data: await stagesOf(ctx) });

export async function createStage(ctx: ModuleCtx, body: LeadStageBody): Promise<LeadStageView> {
  await stagesOf(ctx);
  const id = await uniqueName(body.name, () => insertRow(ctx, 'lead_stages', { name: body.name, kind: 'open', position: body.position, active: body.active }));
  await auditModule(ctx, AUDIT_ACTIONS.LEAD_STAGE_SAVED, 'lead_stage', id, { name: body.name });
  return found((await repo.listStages(ctx)).find((s) => s.id === id));
}

export async function updateStage(ctx: ModuleCtx, id: string, body: LeadStageUpdateBody): Promise<LeadStageView> {
  const stage = found((await repo.listStages(ctx)).find((s) => s.id === id));
  assertRecordVersion(stage.version, body.version);
  // The two ending stages always stay, and a step with leads on it cannot be hidden from under them.
  if (!body.active && (stage.kind !== 'open' || stage.leadCount > 0)) throw new AppError('LEAD_STAGE_IN_USE');
  await uniqueName(body.name, () => updateRow(ctx, 'lead_stages', id, { name: body.name, position: body.position, active: body.active }));
  await auditModule(ctx, AUDIT_ACTIONS.LEAD_STAGE_SAVED, 'lead_stage', id, { name: body.name });
  return found((await repo.listStages(ctx)).find((s) => s.id === id));
}

// ------------------------------------------------------------------ leads

/** Whoever holds a role in this company, plus the caller (an accountant working from their firm holds none here). */
export async function people(ctx: ModuleCtx) {
  const held = await rbac.listAssignmentsAt(ctx.client, { scopeType: 'company', scopeId: ctx.companyId });
  return { data: await repo.people(ctx, [...new Set([ctx.actor.userId, ...held.map((a) => a.userId)])]) };
}

export const list = (ctx: ModuleCtx, query: LeadListQuery) => repo.listLeads(ctx, query, ctx.actor.userId);

export async function board(ctx: ModuleCtx): Promise<LeadBoard> {
  const stages = (await stagesOf(ctx)).filter((s) => s.kind === 'open' && s.active);
  return { columns: await repo.board(ctx, stages, BOARD_LIMIT) };
}

export async function get(ctx: ModuleCtx, id: string): Promise<LeadDetail> {
  const lead = found(await repo.findLead(ctx, id));
  const items = await repo.listItems(ctx, id);
  return {
    ...lead,
    items: items.map((i) => ({ item: { id: i.itemId, name: i.name, code: i.code, unit: i.unit }, quantity: i.quantity, rate: i.rate })),
    activities: await repo.listActivities(ctx, id),
    stageHistory: await repo.listHistory(ctx, id),
  };
}

const columns = (b: LeadBody) => ({
  name: b.name,
  contact_name: b.contactName,
  phone: b.phone,
  email: b.email,
  city: b.city,
  source: b.source,
  owner_id: b.ownerId,
  expected_value: b.expectedValue,
  expected_on: b.expectedOn,
  notes: b.notes,
});

async function assertRefs(ctx: ModuleCtx, body: LeadBody): Promise<void> {
  if (body.ownerId && !(await people(ctx)).data.some((p) => p.id === body.ownerId)) throw fieldError('ownerId', 'NOT_FOUND');
  const ids = body.items.map((i) => i.itemId);
  if (ids.length === 0) return;
  const known = new Set((await masters.getItemsByIds(ctx.client, ctx.companyId, ids)).filter((i) => i.status === 'active').map((i) => i.id));
  const missing = ids.findIndex((id) => !known.has(id));
  if (missing >= 0) throw fieldError(`items.${missing}.itemId`, 'NOT_FOUND');
}

export async function create(ctx: ModuleCtx, body: LeadBody): Promise<LeadDetail> {
  await assertRefs(ctx, body);
  const first = found((await stagesOf(ctx)).find((s) => s.kind === 'open' && s.active));
  const code = await nextCode(ctx, 'LD');
  const id = await insertRow(ctx, 'leads', { code, ...columns(body), stage_id: first.id, created_by: ctx.actor.userId, updated_by: ctx.actor.userId });
  await repo.replaceItems(ctx, id, body.items);
  await insertRow(ctx, 'lead_stage_history', { lead_id: id, to_stage_id: first.id, created_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.LEAD_SAVED, 'lead', id, { code, name: body.name });
  return get(ctx, id);
}

export async function update(ctx: ModuleCtx, id: string, { version, ...body }: LeadUpdateBody): Promise<LeadDetail> {
  const lead = found(await repo.findLead(ctx, id));
  assertRecordVersion(lead.version, version);
  await assertRefs(ctx, body);
  await updateRow(ctx, 'leads', id, { ...columns(body), updated_by: ctx.actor.userId });
  await repo.replaceItems(ctx, id, body.items);
  await auditModule(ctx, AUDIT_ACTIONS.LEAD_SAVED, 'lead', id, { code: lead.code, name: body.name });
  return get(ctx, id);
}

async function setStage(ctx: ModuleCtx, lead: repo.LeadRecord, stage: LeadStageView, extra: Record<string, unknown>): Promise<void> {
  await updateRow(ctx, 'leads', lead.id, { ...extra, stage_id: stage.id, updated_by: ctx.actor.userId });
  if (stage.id === lead.stage.id) return;
  await insertRow(ctx, 'lead_stage_history', { lead_id: lead.id, from_stage_id: lead.stage.id, to_stage_id: stage.id, created_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.LEAD_STAGE_CHANGED, 'lead', lead.id, { code: lead.code, from: lead.stage.name, to: stage.name });
}

export async function moveStage(ctx: ModuleCtx, id: string, body: LeadStageMoveBody): Promise<LeadDetail> {
  const lead = found(await repo.findLead(ctx, id));
  assertRecordVersion(lead.version, body.version);
  const stage = (await repo.listStages(ctx)).find((s) => s.id === body.stageId && s.active);
  if (!stage) throw fieldError('stageId', 'NOT_FOUND');
  if (stage.kind === 'lost' && !body.lostReason) throw fieldError('lostReason', 'REQUIRED');
  await setStage(ctx, lead, stage, { lost_reason: stage.kind === 'lost' ? body.lostReason : null });
  return get(ctx, id);
}

/** Won: links or creates the customer, and optionally starts the first quotation from the lead's items. */
export async function convert(ctx: ModuleCtx, id: string, body: LeadConvertBody): Promise<LeadDetail> {
  const lead = found(await repo.findLead(ctx, id));
  assertRecordVersion(lead.version, body.version);
  assertState(lead.customer === null);
  let customerId = body.customerId;
  if (customerId) {
    const party = await masters.getParty(ctx.client, ctx.companyId, customerId);
    if (party.partyType === 'supplier' || party.status !== 'active') throw fieldError('customerId', 'NOT_ALLOWED');
  } else {
    requirePermission(ctx, 'masters.create');
    const party = await masters.createParty(
      ctx.client,
      ctx.companyId,
      {
        name: lead.name,
        partyType: 'customer',
        stateCode: body.stateCode!,
        ...(body.gstin ? { gstin: body.gstin } : {}),
        ...(lead.phone ? { phone: lead.phone } : {}),
        ...(lead.email ? { email: lead.email } : {}),
        ...(lead.city ? { city: lead.city } : {}),
      },
      ctx.actor,
    );
    customerId = party.id;
  }
  let quotationId: string | null = null;
  if (body.quotation) {
    requirePermission(ctx, 'sales.create');
    const items = await repo.listItems(ctx, id);
    if (items.length === 0) throw new AppError('LEAD_HAS_NO_ITEMS');
    const { date } = await accounting.resolveReadDate(ctx, undefined);
    quotationId = (await salesDocuments.createDraft(ctx, QUOTATION_SPEC, { date, customerId, lines: items.map((i) => ({ itemId: i.itemId, quantity: i.quantity, rate: i.rate })) })).id;
  }
  const won = found((await repo.listStages(ctx)).find((s) => s.kind === 'won'));
  await setStage(ctx, lead, won, { customer_id: customerId, quotation_id: quotationId, lost_reason: null });
  await auditModule(ctx, AUDIT_ACTIONS.LEAD_CONVERTED, 'lead', id, { code: lead.code, name: lead.name, value: money(lead.expectedValue) });
  return get(ctx, id);
}

// ------------------------------------------------------------------ follow-ups

export async function addActivity(ctx: ModuleCtx, id: string, body: LeadActivityBody): Promise<LeadDetail> {
  found(await repo.findLead(ctx, id));
  await insertRow(ctx, 'lead_activities', { lead_id: id, kind: body.kind, note: body.note, due_on: body.dueOn, created_by: ctx.actor.userId });
  return get(ctx, id);
}

export async function finishActivity(ctx: ModuleCtx, id: string): Promise<LeadDetail> {
  const activity = found(await repo.findActivity(ctx, id));
  assertState(activity.dueOn !== null && !activity.done);
  await repo.finishActivity(ctx, id, ctx.actor.userId);
  return get(ctx, activity.leadId);
}

export async function followUps(ctx: ModuleCtx, mine: boolean): Promise<{ data: LeadFollowUpView[] }> {
  const { today } = await accounting.resolveReadDate(ctx, undefined);
  return { data: await repo.followUps(ctx, today, mine ? ctx.actor.userId : null) };
}

export async function report(ctx: ModuleCtx, query: LeadReportQuery): Promise<LeadReport> {
  await repo.ensureStages(ctx);
  const { today } = await accounting.resolveReadDate(ctx, undefined);
  const to = query.to ?? today;
  const from = query.from ?? financialYearOf(to, await accounting.getFyStartMonth(ctx)).startDate;
  if (from > to) throw fieldError('from', 'DATE_RANGE_INVALID');
  return { from, to, ...(await repo.report(ctx, from, to)) };
}
