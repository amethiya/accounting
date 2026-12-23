import {
  PROFIT_FIGURE_KEYS,
  type ProjectBody,
  type ProjectDetail,
  type ProjectEntryBody,
  type ProjectFigures,
  type ProjectHoursQuery,
  type ProjectHoursRow,
  type ProjectInvoiceBody,
  type ProjectListQuery,
  type ProjectPersonBody,
  type ProjectPersonUpdateBody,
  type ProjectPersonView,
  type ProjectProfitRow,
  type ProjectTimeBody,
  type ProjectTimeQuery,
  type ProjectTimeUpdateBody,
  type ProjectTimeView,
  type ProjectUpdateBody,
  type ProjectView,
  type RecordListQuery,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './projects.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertRecordVersion, auditModule, fieldError, found, insertRow, lockOn, money, nextCode, requirePermission, uniqueName, updateRow, type ModuleCtx } from '../../common/module-kit.js';
import * as accounting from '../accounting/accounting.service.js';
import * as masters from '../masters/masters.service.js';
import * as salesDocuments from '../sales/sales.documents.service.js';
import { INVOICE_SPEC } from '../sales/sales.invoices.service.js';

/**
 * Job costing. A project owns no money of its own: income and costs are the posted entries tagged to it, and time is
 * valued at each person's rate on the day it was logged. Billing makes an ordinary draft sales invoice.
 */
const changedBy = (ctx: ModuleCtx) => ({ updated_by: ctx.actor.userId });
const seesProfit = (ctx: ModuleCtx): boolean => PROFIT_FIGURE_KEYS.every((key) => (ctx.permissions as ReadonlySet<string>).has(key));

const toView = (p: repo.ProjectRecord): ProjectView => ({
  id: p.id,
  code: p.code,
  name: p.name,
  customer: p.customerId ? { id: p.customerId, name: p.customerName ?? '' } : null,
  billing: p.billing,
  status: p.status,
  endOn: p.endOn,
  hours: p.hours,
  unbilled: p.unbilled,
  version: p.version,
});
function figuresOf(p: repo.ProjectRecord, t: { revenue: string; costs: string } | undefined): ProjectFigures {
  const [revenue, costs] = [t?.revenue ?? '0.00', t?.costs ?? '0.00'];
  return { revenue, costs, timeCost: p.timeCost, profit: money(new Decimal(revenue).minus(costs).minus(p.timeCost)) };
}

export async function list(ctx: ModuleCtx, query: ProjectListQuery) {
  const page = await repo.listProjects(ctx, query);
  return { ...page, data: page.data.map(toView) };
}
export async function get(ctx: ModuleCtx, id: string): Promise<ProjectDetail> {
  const p = found(await repo.findProject(ctx, id));
  const profit = seesProfit(ctx);
  return {
    ...toView(p),
    startOn: p.startOn,
    contractValue: p.contractValue,
    budgetCost: p.budgetCost,
    budgetHours: p.budgetHours,
    notes: p.notes,
    figures: profit ? figuresOf(p, (await repo.totals(ctx, id))[0]) : null,
    entries: (await repo.listEntries(ctx, id)).map((e) => ({
      id: e.id,
      voucher: e.voucherId ? { id: e.voucherId, number: e.number ?? '', date: e.date ?? '', narration: e.narration } : null,
      invoiceId: e.sourceType === 'sales_invoice' ? e.sourceId : null,
      share: e.share,
      income: profit ? e.income : null,
      expense: profit ? e.expense : null,
    })),
  };
}

async function columns(ctx: ModuleCtx, b: ProjectBody) {
  if (b.customerId) {
    const party = await masters.getParty(ctx.client, ctx.companyId, b.customerId);
    if (party.partyType === 'supplier') throw fieldError('customerId', 'NOT_ALLOWED');
  }
  return {
    name: b.name,
    customer_id: b.customerId,
    billing: b.billing,
    status: b.status,
    start_on: b.startOn,
    end_on: b.endOn,
    contract_value: b.contractValue,
    budget_cost: b.budgetCost,
    budget_hours: b.budgetHours,
    notes: b.notes,
    ...changedBy(ctx),
  };
}
export async function create(ctx: ModuleCtx, body: ProjectBody): Promise<ProjectDetail> {
  const values = await columns(ctx, body);
  const code = await nextCode(ctx, 'PR');
  const id = await insertRow(ctx, 'projects', { code, ...values, created_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.PROJECT_SAVED, 'project', id, { code, name: body.name });
  return get(ctx, id);
}
export async function update(ctx: ModuleCtx, id: string, body: ProjectUpdateBody): Promise<ProjectDetail> {
  const current = found(await repo.findProject(ctx, id));
  assertRecordVersion(current.version, body.version);
  await updateRow(ctx, 'projects', id, await columns(ctx, body));
  await auditModule(ctx, AUDIT_ACTIONS.PROJECT_SAVED, 'project', id, { code: current.code, name: body.name, status: body.status });
  return get(ctx, id);
}
async function openProject(ctx: ModuleCtx, id: string): Promise<repo.ProjectRecord> {
  const project = found(await repo.findProject(ctx, id));
  if (project.status === 'done') throw new AppError('PROJECT_CLOSED');
  return project;
}

// ------------------------------------------------------------------ people and time

const personView = (ctx: ModuleCtx, p: repo.PersonRecord): ProjectPersonView => ({ ...p, costRate: seesProfit(ctx) ? p.costRate : null });
export const listPeople = async (ctx: ModuleCtx) => ({ data: (await repo.listPeople(ctx)).map((p) => personView(ctx, p)) });
export async function savePerson(ctx: ModuleCtx, id: string | null, body: ProjectPersonBody | ProjectPersonUpdateBody): Promise<ProjectPersonView> {
  const values = { name: body.name, bill_rate: body.billRate, cost_rate: body.costRate, active: body.active, ...changedBy(ctx) };
  const savedId = await uniqueName(body.name, async () => {
    if (!id) return insertRow(ctx, 'project_people', { ...values, created_by: ctx.actor.userId });
    const current = found(await repo.findPerson(ctx, id));
    if ('version' in body) assertRecordVersion(current.version, body.version);
    await updateRow(ctx, 'project_people', id, values);
    return id;
  });
  await auditModule(ctx, AUDIT_ACTIONS.PROJECT_PERSON_SAVED, 'project_person', savedId, { name: body.name });
  return personView(ctx, found(await repo.findPerson(ctx, savedId)));
}

export const listTime = (ctx: ModuleCtx, query: ProjectTimeQuery) => repo.listTime(ctx, query);
export async function saveTime(ctx: ModuleCtx, id: string | null, body: ProjectTimeBody | ProjectTimeUpdateBody): Promise<ProjectTimeView> {
  const project = await openProject(ctx, body.projectId);
  const person = found(await repo.findPerson(ctx, body.personId));
  const { today } = await accounting.resolveReadDate(ctx, undefined);
  if (body.date > today) throw fieldError('date', 'DATE_RANGE_INVALID');
  const current = id ? found(await repo.findTime(ctx, id)) : null;
  if (current?.invoiceId) throw new AppError('PROJECT_TIME_BILLED');
  if (current && 'version' in body) assertRecordVersion(current.version, body.version);
  if (!person.active && current?.personId !== person.id) throw fieldError('personId', 'INACTIVE');
  const values = { project_id: project.id, person_id: person.id, worked_on: body.date, hours: body.hours, note: body.note, billable: body.billable, ...changedBy(ctx) };
  // Rates are kept as they were when the time was logged, unless it is moved to another person.
  const rates = current?.personId === person.id ? {} : { bill_rate: person.billRate, cost_rate: person.costRate };
  let savedId = id;
  if (savedId) await updateRow(ctx, 'project_time', savedId, { ...values, ...rates, invoice_id: null });
  else savedId = await insertRow(ctx, 'project_time', { ...values, bill_rate: person.billRate, cost_rate: person.costRate, created_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.PROJECT_TIME_SAVED, 'project', project.id, { code: project.code, person: person.name, date: body.date, hours: body.hours });
  return repo.mapTime(found(await repo.findTime(ctx, savedId)));
}
export async function removeTime(ctx: ModuleCtx, id: string): Promise<{ id: string }> {
  const row = found(await repo.findTime(ctx, id));
  if (row.invoiceId) throw new AppError('PROJECT_TIME_BILLED');
  await repo.removeRow(ctx, 'project_time', id);
  await auditModule(ctx, AUDIT_ACTIONS.PROJECT_TIME_REMOVED, 'project', row.projectId, { person: row.personName, date: row.date, hours: row.hours });
  return { id };
}

// ------------------------------------------------------------------ entries

export async function listCandidates(ctx: ModuleCtx, query: RecordListQuery) {
  requireProfit(ctx);
  return repo.listCandidates(ctx, query);
}
export async function addEntry(ctx: ModuleCtx, projectId: string, body: ProjectEntryBody): Promise<ProjectDetail> {
  requireProfit(ctx);
  const project = await openProject(ctx, projectId);
  await lockOn(ctx, `project-entry:${body.voucherId}`);
  const entry = await repo.findCandidate(ctx, body.voucherId);
  if (!entry) throw new AppError('PROJECT_ENTRY_NOT_USABLE');
  if (new Decimal(body.share).gt(entry.shareLeft)) throw fieldError('share', 'TOO_LARGE');
  await uniqueName(entry.number, () =>
    insertRow(ctx, 'project_entries', { project_id: projectId, voucher_id: entry.id, source_type: entry.sourceType, source_id: entry.sourceId, share: body.share, created_by: ctx.actor.userId, ...changedBy(ctx) }),
  );
  await auditModule(ctx, AUDIT_ACTIONS.PROJECT_ENTRY_ADDED, 'project', projectId, { code: project.code, entry: entry.number, share: body.share });
  return get(ctx, projectId);
}
export async function removeEntry(ctx: ModuleCtx, id: string): Promise<ProjectDetail> {
  const entry = found(await repo.findEntry(ctx, id));
  await repo.removeRow(ctx, 'project_entries', id);
  await auditModule(ctx, AUDIT_ACTIONS.PROJECT_ENTRY_REMOVED, 'project', entry.projectId, { entryId: id });
  return get(ctx, entry.projectId);
}

// ------------------------------------------------------------------ billing and reports

export async function invoice(ctx: ModuleCtx, id: string, body: ProjectInvoiceBody): Promise<{ invoiceId: string }> {
  requirePermission(ctx, 'sales.create');
  await lockOn(ctx, `project:${id}`);
  const project = found(await repo.findProject(ctx, id));
  if (!project.customerId) throw new AppError('PROJECT_NO_CUSTOMER');
  const rows = await repo.findTimes(ctx, id, body.timeIds);
  if (rows.length !== new Set(body.timeIds).size) throw fieldError('timeIds', 'NOT_FOUND');
  if (rows.some((r) => !r.open)) throw new AppError('PROJECT_TIME_BILLED');
  const groups = new Map<string, { person: string; rate: string; hours: Decimal }>();
  for (const r of rows) {
    const key = `${r.personId}:${r.billRate}`;
    const group = groups.get(key) ?? { person: r.personName, rate: r.billRate, hours: new Decimal(0) };
    groups.set(key, { ...group, hours: group.hours.plus(r.hours) });
  }
  const label = body.description ?? project.name;
  const lines = [...groups.values()].map((g) => ({ itemId: body.itemId, description: `${label}: ${g.person}`, quantity: g.hours.toString(), rate: g.rate }));
  if (body.fixedAmount) lines.push({ itemId: body.itemId, description: label, quantity: '1', rate: body.fixedAmount });
  const { date } = await accounting.resolveReadDate(ctx, undefined);
  const { id: invoiceId } = await salesDocuments.createDraft(ctx, INVOICE_SPEC, { date, customerId: project.customerId, lines });
  await repo.markBilled(ctx, body.timeIds, invoiceId);
  await insertRow(ctx, 'project_entries', { project_id: id, source_type: 'sales_invoice', source_id: invoiceId, created_by: ctx.actor.userId, ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.PROJECT_INVOICED, 'project', id, { code: project.code, invoiceId, lines: lines.length });
  return { invoiceId };
}

function requireProfit(ctx: ModuleCtx): void {
  if (!seesProfit(ctx)) throw new AppError('RBAC_PERMISSION_MISSING', { permission: PROFIT_FIGURE_KEYS.join(', ') });
}
export async function profitReport(ctx: ModuleCtx): Promise<{ data: ProjectProfitRow[] }> {
  requireProfit(ctx);
  const totals = new Map((await repo.totals(ctx, null)).map((t) => [t.projectId, t]));
  return {
    data: (await repo.allProjects(ctx)).map((p) => ({
      ...figuresOf(p, totals.get(p.id)),
      id: p.id,
      code: p.code,
      name: p.name,
      status: p.status,
      hours: p.hours,
      contractValue: p.contractValue,
      budgetCost: p.budgetCost,
      budgetHours: p.budgetHours,
    })),
  };
}
export const hoursReport = async (ctx: ModuleCtx, query: ProjectHoursQuery): Promise<{ data: ProjectHoursRow[] }> => ({
  data: (await repo.hoursByPerson(ctx, query)).map((r) => ({ person: { id: r.personId, name: r.personName }, project: { id: r.projectId, name: r.projectName }, hours: r.hours, billableHours: r.billableHours, amount: r.amount })),
});
