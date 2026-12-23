import {
  EXPENSE_RECURRING_FEATURE,
  expenseTemplate,
  recurringSchedule as schedule,
  type ExpenseRecurringBody,
  type ExpenseRecurringDetail,
  type ExpenseRecurringListQuery,
  type ExpenseRecurringView,
  type ExpenseTemplate,
  type Paginated,
  type RecurringPauseReason,
} from '@books/shared';
import type { PoolClient } from 'pg';

import { addDaysIso } from './expenses.compute.js';
import * as core from './expenses.documents.service.js';
import * as repo from './expenses.recurring.repository.js';
import type { ExpensesCtx } from './expenses.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as settingsService from '../settings/settings.service.js';

/**
 * T-1506: recurring expense profiles. A profile is an expense template plus a schedule; a run saves a
 * DRAFT expense dated its scheduled day and nothing else. This module never numbers, submits, posts or
 * attaches a receipt (HANDOFF section 9.4, plan section 4.3): the drafts go through `core.createDraft`,
 * the same save a user's own draft takes, so nothing here writes a voucher.
 *
 * Every function runs in the CALLER's transaction through `ctx.client`; none begins or commits. The
 * scan (`expenses.recurring.scan.ts`) opens one transaction per profile. The service takes no permission
 * decisions: the controller does (the scan resolves the owner's permissions itself, D4).
 */

export const MAX_PER_RUN = 24;

type Row = repo.ProfileRow;
type AuditCtx = Pick<ExpensesCtx, 'client' | 'companyId' | 'actor'>;

// ------------------------------------------------------------------ helpers

function scheduleOf(row: Row): schedule.Schedule {
  return { unit: row.intervalUnit, every: row.intervalCount, dayOfMonth: row.dayOfMonth, startDate: row.startDate, endDate: row.endDate, maxOccurrences: row.maxOccurrences };
}

function templateOf(row: Row): ExpenseTemplate {
  return expenseTemplate.parse(row.template);
}

/** The shared input shape to a normalised, validated schedule (D2): a weekly one has no day of month, others default to the start day. */
function normaliseSchedule(input: ExpenseRecurringBody['schedule']): schedule.Schedule {
  const s: schedule.Schedule = {
    unit: input.unit,
    every: input.every,
    dayOfMonth: input.unit === 'week' ? null : (input.dayOfMonth ?? Number(input.startDate.slice(8, 10))),
    startDate: input.startDate,
    endDate: input.endDate ?? null,
    maxOccurrences: input.maxOccurrences ?? null,
  };
  const problem = schedule.scheduleProblem(s);
  if (problem) throw new AppError('EXPENSE_RECURRING_SCHEDULE_INVALID', undefined, { fieldIssues: { [`schedule.${problem}`]: [{ code: 'DATE_RANGE_INVALID' }] } });
  return s;
}

function assertState(row: Row, allowed: Array<Row['status']>, expectedVersion?: number): void {
  if (!allowed.includes(row.status)) throw new AppError('EXPENSE_RECURRING_STATE_INVALID', { status: row.status });
  if (expectedVersion !== undefined && row.version !== expectedVersion) throw new AppError('EXPENSE_VERSION_CONFLICT', { expected: expectedVersion, current: row.version });
}

async function assertFeatureOn(ctx: ExpensesCtx): Promise<void> {
  if (!(await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, EXPENSE_RECURRING_FEATURE))) {
    throw new AppError('EXPENSE_FEATURE_DISABLED', { feature: EXPENSE_RECURRING_FEATURE });
  }
}

async function lock(ctx: ExpensesCtx, id: string): Promise<Row> {
  const row = await repo.findProfile(ctx.client, ctx.companyId, id, true);
  if (!row) throw new AppError('EXPENSE_RECURRING_NOT_FOUND');
  return row;
}

/** The body a template plus an occurrence date makes: the same input a user's own draft save takes (D3). */
function expenseBody(template: ExpenseTemplate, date: string): core.ExpenseSaveBody {
  const { dueInDays, ...rest } = template;
  const dueDate = template.paymentMode === 'payable' && dueInDays !== null && dueInDays !== undefined ? { dueDate: addDaysIso(date, dueInDays) } : {};
  return { ...rest, date, ...dueDate } as core.ExpenseSaveBody;
}

/** Runs `fn` inside a savepoint: a failure undoes only what `fn` wrote, and the transaction stays usable. */
export async function attempt<T>(client: PoolClient, fn: () => Promise<T>): Promise<T> {
  await client.query('SAVEPOINT expense_recurring_attempt');
  try {
    const result = await fn();
    await client.query('RELEASE SAVEPOINT expense_recurring_attempt');
    return result;
  } catch (err) {
    await client.query('ROLLBACK TO SAVEPOINT expense_recurring_attempt');
    await client.query('RELEASE SAVEPOINT expense_recurring_attempt');
    throw err;
  }
}

/**
 * D1: resolves the template exactly as a draft save does (party, categories, tax rates, paid-from
 * ledger, state) without writing, and returns the totals it would have. A failure is
 * `EXPENSE_RECURRING_TEMPLATE_INVALID` wrapping the first reason.
 */
async function resolveTemplate(ctx: ExpensesCtx, template: ExpenseTemplate): Promise<{ taxableTotal: string; grandTotal: string }> {
  const env = await core.loadEnvironment(ctx);
  try {
    const { header } = await core.prepare(ctx, expenseBody(template, env.today), env);
    return { taxableTotal: header.taxableTotal ?? '0.00', grandTotal: header.grandTotal ?? '0.00' };
  } catch (err) {
    if (err instanceof AppError) {
      throw new AppError('EXPENSE_RECURRING_TEMPLATE_INVALID', { reason: err.reason }, err.fieldIssues ? { fieldIssues: err.fieldIssues } : undefined);
    }
    throw err;
  }
}

async function audit(ctx: AuditCtx, action: keyof typeof AUDIT_ACTIONS, row: Pick<Row, 'id' | 'name' | 'partyId'>, extra: Record<string, unknown> = {}): Promise<void> {
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS[action],
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'expense_recurring_profile',
      entityId: row.id,
      summary: { name: row.name, partyId: row.partyId, ...extra },
    },
    { userId: ctx.actor.userId, ...(ctx.actor.ip ? { ip: ctx.actor.ip } : {}), ...(ctx.actor.requestId ? { requestId: ctx.actor.requestId } : {}) },
  );
}

// -------------------------------------------------------------------- views

async function toView(ctx: ExpensesCtx, row: Row): Promise<ExpenseRecurringView> {
  const s = scheduleOf(row);
  const template = templateOf(row);
  let totals = { taxableTotal: '0.00', grandTotal: '0.00' };
  try {
    totals = await resolveTemplate(ctx, template);
  } catch (err) {
    // A paused profile can hold a template that no longer resolves; the view still renders (totals 0.00).
    if (!(err instanceof AppError)) throw err;
  }
  const names = await repo.categoryNames(ctx.client, ctx.companyId, [...new Set(template.lines.map((l) => l.categoryId))]);
  const categories = [...new Set(template.lines.map((l) => names.get(l.categoryId)).filter((n): n is string => !!n))];
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    pausedReason: row.pausedReason,
    party: row.partyId && row.partyName ? { id: row.partyId, name: row.partyName } : null,
    vendorName: template.vendorName ?? null,
    categories,
    paymentMode: template.paymentMode,
    schedule: { unit: s.unit, every: s.every, dayOfMonth: s.dayOfMonth, startDate: s.startDate, endDate: s.endDate, maxOccurrences: s.maxOccurrences },
    nextRunDate: row.nextRunDate,
    upcoming: row.status === 'ended' ? [] : schedule.upcoming(s, row.nextRunDate, row.generatedCount, 6),
    generatedCount: row.generatedCount,
    owner: { id: row.ownerUserId, name: row.ownerName },
    lastRunAt: row.lastRunAt,
    lastError: row.lastErrorCode && row.lastErrorAt ? { code: row.lastErrorCode, at: row.lastErrorAt } : null,
    templateTotals: totals,
    version: row.version,
    createdAt: row.createdAt,
  };
}

async function viewById(ctx: ExpensesCtx, id: string): Promise<ExpenseRecurringView> {
  const row = await repo.findProfile(ctx.client, ctx.companyId, id);
  if (!row) throw new AppError('EXPENSE_RECURRING_NOT_FOUND');
  return toView(ctx, row);
}

export async function list(ctx: ExpensesCtx, query: ExpenseRecurringListQuery): Promise<Paginated<ExpenseRecurringView>> {
  const { rows, total } = await repo.listProfiles(ctx.client, ctx.companyId, query);
  const data: ExpenseRecurringView[] = [];
  for (const row of rows) data.push(await toView(ctx, row));
  return { data, page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) };
}

export async function get(ctx: ExpensesCtx, id: string): Promise<ExpenseRecurringDetail> {
  const row = await repo.findProfile(ctx.client, ctx.companyId, id);
  if (!row) throw new AppError('EXPENSE_RECURRING_NOT_FOUND');
  const recent = await core.listForRecurringProfile(ctx, id, 10);
  return { ...(await toView(ctx, row)), template: templateOf(row), recentExpenses: recent };
}

// ------------------------------------------------------------------- writes

function writeOf(body: ExpenseRecurringBody, s: schedule.Schedule, nextRunDate: string | null): repo.ProfileWrite {
  return {
    name: body.name,
    partyId: body.template.partyId ?? null,
    template: body.template,
    intervalUnit: s.unit,
    intervalCount: s.every,
    dayOfMonth: s.dayOfMonth,
    startDate: s.startDate,
    endDate: s.endDate,
    maxOccurrences: s.maxOccurrences,
    nextRunDate,
  };
}

/** D1, D2, D8: validates the template and schedule, then saves an active profile. The first run is the first date on or after the start. */
export async function create(ctx: ExpensesCtx, body: ExpenseRecurringBody): Promise<ExpenseRecurringView> {
  await assertFeatureOn(ctx);
  const s = normaliseSchedule(body.schedule);
  await resolveTemplate(ctx, body.template);
  const next = schedule.nextRunFrom(s, s.startDate, 0);
  const id = await repo.insertProfile(ctx.client, ctx.companyId, writeOf(body, s, next), ctx.actor.userId);
  await audit(ctx, 'EXPENSE_RECURRING_CREATED', { id, name: body.name, partyId: body.template.partyId ?? null }, { unit: s.unit, every: s.every, nextRunDate: next });
  return viewById(ctx, id);
}

const sameSchedule = (a: schedule.Schedule, b: schedule.Schedule): boolean =>
  a.unit === b.unit && a.every === b.every && a.dayOfMonth === b.dayOfMonth && a.startDate === b.startDate && a.endDate === b.endDate && a.maxOccurrences === b.maxOccurrences;

async function currentDate(ctx: ExpensesCtx): Promise<string> {
  return (await core.loadEnvironment(ctx)).today;
}

/**
 * D7: edit while not ended, at the version the caller saw. A schedule change recomputes the next run
 * from today; drafts already generated are untouched. The editor becomes the owner (D4).
 */
export async function update(ctx: ExpensesCtx, id: string, body: ExpenseRecurringBody, expectedVersion: number): Promise<ExpenseRecurringView> {
  const row = await lock(ctx, id);
  assertState(row, ['active', 'paused'], expectedVersion);
  await assertFeatureOn(ctx);
  const s = normaliseSchedule(body.schedule);
  await resolveTemplate(ctx, body.template);
  let next = row.nextRunDate;
  if (!sameSchedule(s, scheduleOf(row))) {
    const today = await currentDate(ctx);
    next = schedule.nextRunFrom(s, today > s.startDate ? today : s.startDate, row.generatedCount);
    if (next === null) throw new AppError('EXPENSE_RECURRING_SCHEDULE_INVALID', undefined, { fieldIssues: { 'schedule.endDate': [{ code: 'DATE_RANGE_INVALID' }] } });
  }
  await repo.updateProfile(ctx.client, ctx.companyId, id, writeOf(body, s, next), ctx.actor.userId);
  await audit(ctx, 'EXPENSE_RECURRING_UPDATED', row, { nextRunDate: next });
  return viewById(ctx, id);
}

/** `active -> paused` with reason `manual`. */
export async function pause(ctx: ExpensesCtx, id: string, expectedVersion: number): Promise<ExpenseRecurringView> {
  const row = await lock(ctx, id);
  assertState(row, ['active'], expectedVersion);
  await repo.setState(ctx.client, ctx.companyId, id, { status: 'paused', pausedReason: 'manual', nextRunDate: row.nextRunDate }, ctx.actor.userId, true);
  await audit(ctx, 'EXPENSE_RECURRING_PAUSED', row, { reason: 'manual' });
  return viewById(ctx, id);
}

/**
 * `paused -> active`. The next run is the next occurrence on or after today (the missed dates are
 * skipped) unless `catchUp` keeps them. A schedule that has since finished ends the profile.
 */
export async function resume(ctx: ExpensesCtx, id: string, body: { expectedVersion: number; catchUp?: boolean | undefined }): Promise<ExpenseRecurringView> {
  const row = await lock(ctx, id);
  assertState(row, ['paused'], body.expectedVersion);
  const s = scheduleOf(row);
  const today = await currentDate(ctx);
  const next =
    body.catchUp === true && row.nextRunDate !== null && schedule.withinLimits(s, row.nextRunDate, row.generatedCount)
      ? row.nextRunDate
      : schedule.nextRunFrom(s, today > s.startDate ? today : s.startDate, row.generatedCount);
  await repo.setState(ctx.client, ctx.companyId, id, { status: next === null ? 'ended' : 'active', pausedReason: null, nextRunDate: next, clearError: true }, ctx.actor.userId, true);
  await audit(ctx, next === null ? 'EXPENSE_RECURRING_ENDED' : 'EXPENSE_RECURRING_RESUMED', row, { catchUp: body.catchUp === true, nextRunDate: next });
  return viewById(ctx, id);
}

/** `active|paused -> ended`, final: no next run. */
export async function end(ctx: ExpensesCtx, id: string, expectedVersion: number): Promise<ExpenseRecurringView> {
  const row = await lock(ctx, id);
  assertState(row, ['active', 'paused'], expectedVersion);
  await repo.setState(ctx.client, ctx.companyId, id, { status: 'ended', pausedReason: null, nextRunDate: null }, ctx.actor.userId, true);
  await audit(ctx, 'EXPENSE_RECURRING_ENDED', row, { reason: 'manual' });
  return viewById(ctx, id);
}

// --------------------------------------------------------------- generation

export interface Generated {
  id: string;
  date: string;
}

/**
 * D3: generate every occurrence due on or before `upTo` (at most 24 per run, Q-SAL-16 A: each missed
 * one is created, dated its scheduled day) as unnumbered DRAFT expenses, as `ctx.actor`. The profile
 * row is locked; an occurrence that already has its draft is skipped, so a rerun is a no-op. Throws the
 * save's own error when a draft cannot be saved: the caller decides whether that pauses the profile.
 * Not wrapped in a savepoint here, so the caller can undo the whole run (use `attempt`).
 */
export async function generateDue(ctx: ExpensesCtx, profileId: string, opts: { upTo: string }): Promise<{ generated: Generated[]; profile: Row }> {
  const row = await lock(ctx, profileId);
  assertState(row, ['active']);
  const s = scheduleOf(row);
  const template = templateOf(row);
  const generated: Generated[] = [];
  let count = row.generatedCount;
  let next = row.nextRunDate;

  for (let i = 0; i < MAX_PER_RUN && next !== null && next <= opts.upTo; i += 1) {
    const already = await repo.findDraftForOccurrence(ctx.client, ctx.companyId, row.id, next);
    if (!already) {
      const created = await core.createDraft(ctx, expenseBody(template, next), { recurring: { profileId: row.id, occurrence: next } });
      count += 1;
      generated.push({ id: created.id, date: next });
      await audit(ctx, 'EXPENSE_RECURRING_GENERATED', row, { expenseId: created.id, date: next, recurringProfileId: row.id });
    }
    next = schedule.nextRunAfter(s, next, count);
  }

  await repo.recordRun(ctx.client, ctx.companyId, row.id, { nextRunDate: next, generatedCount: count, ended: next === null });
  if (next === null) await audit(ctx, 'EXPENSE_RECURRING_ENDED', row, { reason: 'completed' });
  const profile = (await repo.findProfile(ctx.client, ctx.companyId, row.id))!;
  return { generated, profile };
}

/** D4: pauses an active profile for a system reason (`owner_no_access`, `generation_failed`) and records the error code. */
export async function pauseForSystem(
  ctx: AuditCtx,
  row: Pick<Row, 'id' | 'name' | 'partyId' | 'nextRunDate'>,
  reason: Extract<RecurringPauseReason, 'owner_no_access' | 'generation_failed'>,
  errorCode: string | null,
): Promise<void> {
  await repo.setState(ctx.client, ctx.companyId, row.id, { status: 'paused', pausedReason: reason, nextRunDate: row.nextRunDate, lastErrorCode: errorCode ?? reason.toUpperCase() }, ctx.actor.userId, true);
  await audit(ctx, 'EXPENSE_RECURRING_PAUSED', row, { reason, errorCode });
}

export type RunNowResult = { ok: true; profile: ExpenseRecurringView; generated: Generated[] } | { ok: false; error: AppError };

/**
 * D6: `run-now` as the caller. A save failure undoes the run, pauses the profile (`generation_failed`)
 * and comes back as `{ ok: false, error }` so the controller can answer 422 without rolling the pause back.
 */
export async function runNow(ctx: ExpensesCtx, id: string): Promise<RunNowResult> {
  await assertFeatureOn(ctx);
  const current = await lock(ctx, id);
  assertState(current, ['active']);
  const today = await currentDate(ctx);
  try {
    const { generated } = await attempt(ctx.client, () => generateDue(ctx, id, { upTo: today }));
    return { ok: true, profile: await viewById(ctx, id), generated };
  } catch (err) {
    if (!(err instanceof AppError)) throw err;
    await pauseForSystem(ctx, current, 'generation_failed', err.reason);
    return { ok: false, error: err };
  }
}

/**
 * What the active recurring expenses will cost, by the day the money goes out, up to `until`. Runs still to come only: an
 * expense already made is in the books. A template that no longer resolves is left out (its own page says so).
 */
export async function paymentsPlanned(ctx: ExpensesCtx, until: string): Promise<Array<{ profileId: string; name: string; date: string; amount: string }>> {
  const out: Array<{ profileId: string; name: string; date: string; amount: string }> = [];
  for (const row of await repo.listActive(ctx.client, ctx.companyId)) {
    const template = templateOf(row);
    let amount: string;
    try {
      amount = (await resolveTemplate(ctx, template)).grandTotal;
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      continue;
    }
    const wait = template.paymentMode === 'payable' ? (template.dueInDays ?? 0) : 0;
    const s = scheduleOf(row);
    let generated = row.generatedCount;
    let date = row.nextRunDate;
    while (date !== null && addDaysIso(date, wait) <= until) {
      out.push({ profileId: row.id, name: row.name, date: addDaysIso(date, wait), amount });
      generated += 1;
      date = schedule.nextRunAfter(s, date, generated);
    }
  }
  return out;
}
