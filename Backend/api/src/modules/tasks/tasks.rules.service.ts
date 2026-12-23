import {
  createTaskRuleBody,
  nextTaskOccurrence,
  TASK_RULES_MAX,
  taskOccurrences,
  updateTaskRuleBody,
  type CreateTaskRuleBody,
  type TaskRuleListResponse,
  type TaskRuleSavedResponse,
  type TaskRuleSuggestion,
  type TaskRuleView,
  type UpdateTaskRuleBody,
} from '@books/shared';
import type { PoolClient } from 'pg';

import { engagedCompanies, lockNumbering, today } from './tasks.repository.js';
import * as repo from './tasks.rules.repository.js';
import { audit, canManageRules, requireKey } from './tasks.service.js';
import type { RuleRow, TasksCtx } from './tasks.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import * as gstRules from '../gst/gst.rules.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-2602 - repeating firm work: "this job, for these clients, every month, due on this day". Saving a rule creates the tasks
 * that are already inside its lead time, and a daily scan does the rest. Only firm-wide managers may change rules, because one
 * rule can create work for every client. Editing a rule never changes tasks that exist already.
 */

const addDays = (date: string, days: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * Creates every task of `rule` due between `coveredFrom` and `today + leadDays` that does not exist yet. Then moves
 * `coveredFrom` to today, so a client added later is not given work that was already past due. Safe to repeat.
 */
export async function generate(client: PoolClient, firmId: string, rule: RuleRow, day: string): Promise<number> {
  if (!rule.active) return 0;
  let created = 0;
  const people = rule.assignTo === 'none' ? [] : await tenancyService.listFirmPeople(client, firmId, 'tasks.edit');
  const assigneeFor = (companyId: string): string | null => {
    if (rule.assignTo === 'person') {
      const p = people.find((x) => x.userId === rule.assignee?.id);
      return p && (p.firmWide || p.companyIds.includes(companyId)) ? p.userId : null;
    }
    const staff = people.filter((x) => x.companyIds.includes(companyId));
    return staff.length === 1 ? staff[0]!.userId : null;
  };
  for (const o of taskOccurrences(rule, rule.coveredFrom, addDays(day, rule.leadDays))) {
    const missing = await repo.clientsMissing(client, firmId, rule.id, o.periodStart);
    if (missing.length === 0) continue;
    await lockNumbering(client, firmId);
    created += await repo.insertGenerated(client, firmId, rule, o, missing.map((companyId) => ({ companyId, assigneeId: assigneeFor(companyId) })));
  }
  await repo.setCoveredFrom(client, firmId, rule.id, day);
  return created;
}

function viewOf(r: RuleRow, day: string): TaskRuleView {
  const { coveredFrom: _coveredFrom, createdBy: _createdBy, ...rest } = r;
  return { ...rest, next: nextTaskOccurrence(r, day) };
}

function assertManager(ctx: TasksCtx): void {
  requireKey(ctx, 'tasks.view');
  if (!canManageRules(ctx)) throw new AppError('TASK_RULE_NOT_ALLOWED');
}

const SUGGESTIONS: Omit<TaskRuleSuggestion, 'dueDay'>[] = [
  { key: 'gstr1_monthly', title: 'GSTR-1', frequency: 'monthly', dueMonthOffset: 1 },
  { key: 'gstr3b_monthly', title: 'GSTR-3B', frequency: 'monthly', dueMonthOffset: 1 },
  { key: 'gstr1_quarterly', title: 'GSTR-1', frequency: 'quarterly', dueMonthOffset: 1 },
  { key: 'gstr3b_quarterly', title: 'GSTR-3B', frequency: 'quarterly', dueMonthOffset: 1 },
];
const DUE_RULE: Record<TaskRuleSuggestion['key'], string> = {
  gstr1_monthly: 'gstr1_due_day_monthly',
  gstr1_quarterly: 'gstr1_due_day_quarterly',
  gstr3b_monthly: 'gstr3b_due_day_monthly',
  gstr3b_quarterly: 'gstr3b_due_day_quarterly',
};

export async function list(ctx: TasksCtx): Promise<TaskRuleListResponse> {
  assertManager(ctx);
  const day = await today(ctx.client);
  const { values } = await gstRules.getRulesAsOf(ctx.client, day);
  // Due days are statutory values kept as data (HANDOFF rule 5); a missing one drops the suggestion rather than guessing.
  const suggestions = SUGGESTIONS.flatMap((s) => {
    const dueDay = Number(values[DUE_RULE[s.key]]);
    return Number.isInteger(dueDay) && dueDay >= 1 && dueDay <= 31 ? [{ ...s, dueDay }] : [];
  });
  return { rules: (await repo.listRules(ctx.client, ctx.firmId)).map((r) => viewOf(r, day)), suggestions };
}

async function save(ctx: TasksCtx, id: string | null, input: CreateTaskRuleBody): Promise<TaskRuleSavedResponse> {
  const body = input as ReturnType<typeof createTaskRuleBody.parse>;
  const day = await today(ctx.client);
  const companyIds = [...new Set(body.companyIds)];
  if (companyIds.length > 0) {
    const engaged = await engagedCompanies(ctx.client, ctx.firmId, companyIds);
    // A client that left since the rule was made simply drops off; one that was never the firm's is refused.
    const known = id ? new Set(((await repo.listRules(ctx.client, ctx.firmId, id))[0]?.companies ?? []).map((c) => c.id)) : new Set<string>();
    if (companyIds.some((c) => !engaged.has(c) && !known.has(c))) throw new AppError('TASK_CLIENT_INVALID');
  }
  const assigneeId = body.assigneeId ?? null;
  if (assigneeId !== null && !(await tenancyService.listFirmPeople(ctx.client, ctx.firmId, 'tasks.edit')).some((x) => x.userId === assigneeId)) {
    throw new AppError('TASK_ASSIGNEE_INVALID');
  }
  const values: repo.RuleValues = {
    title: body.title,
    notes: body.notes || null,
    priority: body.priority,
    frequency: body.frequency,
    dueDay: body.dueDay,
    dueMonthOffset: body.dueMonthOffset,
    leadDays: body.leadDays,
    appliesTo: body.appliesTo,
    assignTo: body.assignTo,
    assigneeId,
    active: body.active,
    coveredFrom: day,
  };
  const ruleId = id ?? (await repo.insertRule(ctx.client, ctx.firmId, ctx.userId, values));
  if (id) await repo.updateRule(ctx.client, ctx.firmId, id, values);
  await repo.replaceRuleClients(ctx.client, ctx.firmId, ruleId, companyIds);

  const rule = (await repo.listRules(ctx.client, ctx.firmId, ruleId))[0]!;
  const created = await generate(ctx.client, ctx.firmId, rule, day);
  await audit(ctx, id ? AUDIT_ACTIONS.FIRM_TASK_RULE_UPDATED : AUDIT_ACTIONS.FIRM_TASK_RULE_CREATED, 'firm_task_rule', ruleId, {
    title: rule.title,
    frequency: rule.frequency,
    dueDay: rule.dueDay,
    dueMonthOffset: rule.dueMonthOffset,
    appliesTo: rule.appliesTo,
    clients: rule.clientCount,
    active: rule.active,
    tasksCreated: created,
  });
  return { rule: viewOf(rule, day), created };
}

export async function create(ctx: TasksCtx, input: CreateTaskRuleBody): Promise<TaskRuleSavedResponse> {
  assertManager(ctx);
  requireKey(ctx, 'tasks.create');
  if ((await repo.countRules(ctx.client, ctx.firmId)) >= TASK_RULES_MAX) throw new AppError('TASK_RULE_LIMIT', { max: TASK_RULES_MAX });
  return save(ctx, null, createTaskRuleBody.parse(input));
}

export async function update(ctx: TasksCtx, id: string, input: UpdateTaskRuleBody): Promise<TaskRuleSavedResponse> {
  assertManager(ctx);
  requireKey(ctx, 'tasks.edit');
  const { expectedVersion, ...body } = updateTaskRuleBody.parse(input);
  const version = await repo.lockRule(ctx.client, ctx.firmId, id);
  if (version === null) throw new AppError('TASK_RULE_NOT_FOUND');
  if (version !== expectedVersion) throw new AppError('TASK_VERSION_CONFLICT');
  return save(ctx, id, body);
}

/** Stops the rule for good. Tasks it created stay. */
export async function remove(ctx: TasksCtx, id: string): Promise<void> {
  assertManager(ctx);
  requireKey(ctx, 'tasks.delete');
  if ((await repo.lockRule(ctx.client, ctx.firmId, id)) === null) throw new AppError('TASK_RULE_NOT_FOUND');
  const rule = (await repo.listRules(ctx.client, ctx.firmId, id))[0]!;
  await repo.softDeleteRule(ctx.client, ctx.firmId, id);
  await audit(ctx, AUDIT_ACTIONS.FIRM_TASK_RULE_DELETED, 'firm_task_rule', id, { title: rule.title });
}
