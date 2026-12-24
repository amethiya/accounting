import {
  invoiceListQuery,
  salesInvoiceTemplate,
  type Paginated,
  type RecurringListQuery,
  type RecurringPauseReason,
  type RecurringProfileBody,
  type RecurringProfileDetail,
  type RecurringProfileView,
  type RecurringResumeBody,
  type SalesInvoiceTemplate,
} from '@books/shared';
import type { PoolClient } from 'pg';

import { addDaysIso } from './sales.compute.js';
import * as core from './sales.documents.service.js';
import { INVOICE_SPEC } from './sales.invoices.service.js';
import * as repo from './sales.recurring.repository.js';
import * as schedule from './sales.recurring.schedule.js';
import type { SalesCtx } from './sales.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as settingsService from '../settings/settings.service.js';

/**
 * T-1306: recurring invoice profiles. A profile is an invoice template plus a schedule; a run saves a
 * DRAFT invoice dated its scheduled day and nothing else. This module never numbers, submits, posts or
 * mails anything (HANDOFF section 9.4, plan section 4.3): the drafts go through `core.createDraft`, the
 * same save a user's own draft takes, so nothing here writes a voucher.
 *
 * Every function runs in the CALLER's transaction through `ctx.client`; none begins or commits. The
 * scan (`sales.recurring.scan.ts`) opens one transaction per profile. The service takes no permission
 * decisions: the controller does (the scan resolves the owner's permissions itself, D4).
 */

export const MAX_PER_RUN = 24;
const FEATURE = 'recurring_invoices';

type Row = repo.ProfileRow;

// ------------------------------------------------------------------ helpers

function scheduleOf(row: Row): schedule.Schedule {
  return { unit: row.intervalUnit, every: row.intervalCount, dayOfMonth: row.dayOfMonth, startDate: row.startDate, endDate: row.endDate, maxOccurrences: row.maxOccurrences };
}

function templateOf(row: Row): SalesInvoiceTemplate {
  return salesInvoiceTemplate.parse(row.template);
}

/** The shared input shape to a normalised, validated schedule (D2): a weekly one has no day of month, others default to the start day. */
function normaliseSchedule(input: RecurringProfileBody['schedule']): schedule.Schedule {
  const s: schedule.Schedule = {
    unit: input.unit,
    every: input.every,
    dayOfMonth: input.unit === 'week' ? null : (input.dayOfMonth ?? Number(input.startDate.slice(8, 10))),
    startDate: input.startDate,
    endDate: input.endDate ?? null,
    maxOccurrences: input.maxOccurrences ?? null,
  };
  const problem = schedule.scheduleProblem(s);
  if (problem) throw new AppError('SALES_RECURRING_SCHEDULE_INVALID', undefined, { fieldIssues: { [`schedule.${problem}`]: [{ code: 'DATE_RANGE_INVALID' }] } });
  return s;
}

function assertState(row: Row, allowed: Array<Row['status']>, action: string, expectedVersion?: number): void {
  if (!allowed.includes(row.status)) throw new AppError('SALES_RECURRING_STATE_INVALID', { status: row.status, action });
  if (expectedVersion !== undefined && row.version !== expectedVersion) throw new AppError('SALES_VERSION_CONFLICT', { expected: expectedVersion, current: row.version });
}

async function assertFeatureOn(ctx: SalesCtx): Promise<void> {
  if (!(await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, FEATURE))) throw new AppError('SALES_FEATURE_DISABLED', { feature: FEATURE });
}

async function lock(ctx: SalesCtx, id: string): Promise<Row> {
  const row = await repo.findProfile(ctx.client, ctx.companyId, id, true);
  if (!row) throw new AppError('SALES_RECURRING_NOT_FOUND');
  return row;
}

/** The body a template plus an occurrence date makes: the same input a user's own draft save takes. */
function invoiceBody(template: SalesInvoiceTemplate, date: string): core.SalesBody {
  const { dueDays, ...rest } = template;
  return { ...rest, date, ...(dueDays !== null && dueDays !== undefined ? { dueDate: addDaysIso(date, dueDays) } : {}) };
}

/** Runs `fn` inside a savepoint: a failure undoes only what `fn` wrote, and the transaction stays usable. */
export async function attempt<T>(client: PoolClient, fn: () => Promise<T>): Promise<T> {
  await client.query('SAVEPOINT sales_recurring_attempt');
  try {
    const result = await fn();
    await client.query('RELEASE SAVEPOINT sales_recurring_attempt');
    return result;
  } catch (err) {
    await client.query('ROLLBACK TO SAVEPOINT sales_recurring_attempt');
    await client.query('RELEASE SAVEPOINT sales_recurring_attempt');
    throw err;
  }
}

/**
 * D1: resolves the template exactly as a draft save does (customer, items, tax rates, ledger, state)
 * without writing, and returns the totals it would have. A failure is `SALES_RECURRING_TEMPLATE_INVALID`
 * wrapping the first reason.
 */
async function resolveTemplate(ctx: SalesCtx, template: SalesInvoiceTemplate): Promise<{ taxableTotal: string; grandTotal: string }> {
  const env = await core.loadEnvironment(ctx);
  try {
    const { header } = await core.prepare(ctx, INVOICE_SPEC, invoiceBody(template, env.today), env);
    return { taxableTotal: header.taxableTotal ?? '0.00', grandTotal: header.grandTotal ?? '0.00' };
  } catch (err) {
    if (err instanceof AppError) {
      throw new AppError('SALES_RECURRING_TEMPLATE_INVALID', { reason: err.reason }, err.fieldIssues ? { fieldIssues: err.fieldIssues } : undefined);
    }
    throw err;
  }
}

async function audit(
  ctx: Pick<SalesCtx, 'client' | 'companyId' | 'actor'>,
  action: keyof typeof AUDIT_ACTIONS,
  row: Pick<Row, 'id' | 'name' | 'customerId'>,
  extra: Record<string, unknown> = {},
): Promise<void> {
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS[action],
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'sales_recurring_profile',
      entityId: row.id,
      summary: { name: row.name, customerId: row.customerId, ...extra },
    },
    { userId: ctx.actor.userId, ...(ctx.actor.ip ? { ip: ctx.actor.ip } : {}), ...(ctx.actor.requestId ? { requestId: ctx.actor.requestId } : {}) },
  );
}

// -------------------------------------------------------------------- views

async function toView(ctx: SalesCtx, row: Row): Promise<RecurringProfileView> {
  const s = scheduleOf(row);
  let totals = { taxableTotal: '0.00', grandTotal: '0.00' };
  try {
    totals = await resolveTemplate(ctx, templateOf(row));
  } catch (err) {
    // A paused profile can hold a template that no longer resolves; the view still renders (totals 0.00).
    if (!(err instanceof AppError)) throw err;
  }
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    pausedReason: row.pausedReason,
    customer: { id: row.customerId, name: row.customerName },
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

async function viewById(ctx: SalesCtx, id: string): Promise<RecurringProfileView> {
  const row = await repo.findProfile(ctx.client, ctx.companyId, id);
  if (!row) throw new AppError('SALES_RECURRING_NOT_FOUND');
  return toView(ctx, row);
}

export async function list(ctx: SalesCtx, query: RecurringListQuery): Promise<Paginated<RecurringProfileView>> {
  const { rows, total } = await repo.listProfiles(ctx.client, ctx.companyId, query);
  const data: RecurringProfileView[] = [];
  for (const row of rows) data.push(await toView(ctx, row));
  return { data, page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) };
}

export async function get(ctx: SalesCtx, id: string): Promise<RecurringProfileDetail> {
  const row = await repo.findProfile(ctx.client, ctx.companyId, id);
  if (!row) throw new AppError('SALES_RECURRING_NOT_FOUND');
  const recent = await core.list(ctx, INVOICE_SPEC, invoiceListQuery.parse({ recurringProfileId: id, pageSize: 10, sort: 'date', order: 'desc' }));
  return { ...(await toView(ctx, row)), template: templateOf(row), recentInvoices: recent.data };
}

// ------------------------------------------------------------------- writes

function writeOf(body: RecurringProfileBody, s: schedule.Schedule, nextRunDate: string | null): repo.ProfileWrite {
  return {
    name: body.name,
    customerId: body.template.customerId,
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
export async function create(ctx: SalesCtx, body: RecurringProfileBody): Promise<RecurringProfileView> {
  await assertFeatureOn(ctx);
  const s = normaliseSchedule(body.schedule);
  await resolveTemplate(ctx, body.template);
  const next = schedule.nextRunFrom(s, s.startDate, 0);
  const id = await repo.insertProfile(ctx.client, ctx.companyId, writeOf(body, s, next), ctx.actor.userId);
  await audit(ctx, 'SALES_RECURRING_CREATED', { id, name: body.name, customerId: body.template.customerId }, { unit: s.unit, every: s.every, nextRunDate: next });
  return viewById(ctx, id);
}

const sameSchedule = (a: schedule.Schedule, b: schedule.Schedule): boolean =>
  a.unit === b.unit && a.every === b.every && a.dayOfMonth === b.dayOfMonth && a.startDate === b.startDate && a.endDate === b.endDate && a.maxOccurrences === b.maxOccurrences;

/**
 * D7: edit while not ended, at the version the caller saw. A schedule change recomputes the next run
 * from today; drafts already generated are untouched. The editor becomes the owner (D4).
 */
export async function update(ctx: SalesCtx, id: string, body: RecurringProfileBody, expectedVersion: number): Promise<RecurringProfileView> {
  const row = await lock(ctx, id);
  assertState(row, ['active', 'paused'], 'edited', expectedVersion);
  await assertFeatureOn(ctx);
  const s = normaliseSchedule(body.schedule);
  await resolveTemplate(ctx, body.template);
  let next = row.nextRunDate;
  if (!sameSchedule(s, scheduleOf(row))) {
    const today = await currentDate(ctx);
    next = schedule.nextRunFrom(s, today > s.startDate ? today : s.startDate, row.generatedCount);
    if (next === null) throw new AppError('SALES_RECURRING_SCHEDULE_INVALID', undefined, { fieldIssues: { 'schedule.endDate': [{ code: 'DATE_RANGE_INVALID' }] } });
  }
  await repo.updateProfile(ctx.client, ctx.companyId, id, writeOf(body, s, next), ctx.actor.userId);
  await audit(ctx, 'SALES_RECURRING_UPDATED', row, { nextRunDate: next });
  return viewById(ctx, id);
}

async function currentDate(ctx: SalesCtx): Promise<string> {
  return (await core.loadEnvironment(ctx)).today;
}

/** `active -> paused` with reason `manual`. */
export async function pause(ctx: SalesCtx, id: string, expectedVersion: number): Promise<RecurringProfileView> {
  const row = await lock(ctx, id);
  assertState(row, ['active'], 'paused', expectedVersion);
  await repo.setState(ctx.client, ctx.companyId, id, { status: 'paused', pausedReason: 'manual', nextRunDate: row.nextRunDate }, ctx.actor.userId, true);
  await audit(ctx, 'SALES_RECURRING_PAUSED', row, { reason: 'manual' });
  return viewById(ctx, id);
}

/**
 * `paused -> active`. The next run is the next occurrence on or after today (the missed dates are
 * skipped) unless `catchUp` keeps them. A schedule that has since finished ends the profile.
 */
export async function resume(ctx: SalesCtx, id: string, body: Pick<RecurringResumeBody, 'expectedVersion' | 'catchUp'>): Promise<RecurringProfileView> {
  const row = await lock(ctx, id);
  assertState(row, ['paused'], 'resumed', body.expectedVersion);
  const s = scheduleOf(row);
  const today = await currentDate(ctx);
  const next = body.catchUp === true && row.nextRunDate !== null && schedule.withinLimits(s, row.nextRunDate, row.generatedCount) ? row.nextRunDate : schedule.nextRunFrom(s, today > s.startDate ? today : s.startDate, row.generatedCount);
  await repo.setState(ctx.client, ctx.companyId, id, { status: next === null ? 'ended' : 'active', pausedReason: null, nextRunDate: next, clearError: true }, ctx.actor.userId, true);
  await audit(ctx, next === null ? 'SALES_RECURRING_ENDED' : 'SALES_RECURRING_RESUMED', row, { catchUp: body.catchUp === true, nextRunDate: next });
  return viewById(ctx, id);
}

/** `active|paused -> ended`, final: no next run. */
export async function end(ctx: SalesCtx, id: string, expectedVersion: number): Promise<RecurringProfileView> {
  const row = await lock(ctx, id);
  assertState(row, ['active', 'paused'], 'ended', expectedVersion);
  await repo.setState(ctx.client, ctx.companyId, id, { status: 'ended', pausedReason: null, nextRunDate: null }, ctx.actor.userId, true);
  await audit(ctx, 'SALES_RECURRING_ENDED', row, { reason: 'manual' });
  return viewById(ctx, id);
}

// --------------------------------------------------------------- generation

export interface Generated {
  id: string;
  date: string;
}

/**
 * D3: generate every occurrence due on or before `upTo` (at most 24 per run, Q-SAL-16 A: each missed
 * one is created, dated its scheduled day) as unnumbered DRAFT invoices, as `ctx.actor`. The profile
 * row is locked; an occurrence that already has its draft is skipped, so a rerun is a no-op. Throws the
 * save's own error when a draft cannot be saved: the caller decides whether that pauses the profile.
 * Not wrapped in a savepoint here, so the caller can undo the whole run (use `attempt`).
 */
export async function generateDue(ctx: SalesCtx, profileId: string, opts: { upTo: string }): Promise<{ generated: Generated[]; profile: Row }> {
  const row = await lock(ctx, profileId);
  assertState(row, ['active'], 'run');
  const s = scheduleOf(row);
  const template = templateOf(row);
  const generated: Generated[] = [];
  let count = row.generatedCount;
  let next = row.nextRunDate;

  for (let i = 0; i < MAX_PER_RUN && next !== null && next <= opts.upTo; i += 1) {
    const already = await repo.findDraftForOccurrence(ctx.client, ctx.companyId, row.id, next);
    if (!already) {
      const created = await core.createDraft(ctx, INVOICE_SPEC, invoiceBody(template, next), { recurring: { profileId: row.id, occurrence: next } });
      count += 1;
      generated.push({ id: created.id, date: next });
      await audit(ctx, 'SALES_RECURRING_GENERATED', row, { documentId: created.id, date: next, recurringProfileId: row.id });
    }
    next = schedule.nextRunAfter(s, next, count);
  }

  await repo.recordRun(ctx.client, ctx.companyId, row.id, { nextRunDate: next, generatedCount: count, ended: next === null });
  if (next === null) await audit(ctx, 'SALES_RECURRING_ENDED', row, { reason: 'completed' });
  const profile = (await repo.findProfile(ctx.client, ctx.companyId, row.id))!;
  return { generated, profile };
}

/** D4: pauses an active profile for a system reason (`owner_no_access`, `generation_failed`) and records the error code. */
export async function pauseForSystem(
  ctx: Pick<SalesCtx, 'client' | 'companyId' | 'actor'>,
  row: Pick<Row, 'id' | 'name' | 'customerId' | 'nextRunDate'>,
  reason: Extract<RecurringPauseReason, 'owner_no_access' | 'generation_failed'>,
  errorCode: string | null,
): Promise<void> {
  await repo.setState(ctx.client, ctx.companyId, row.id, { status: 'paused', pausedReason: reason, nextRunDate: row.nextRunDate, lastErrorCode: errorCode ?? reason.toUpperCase() }, ctx.actor.userId, true);
  await audit(ctx, 'SALES_RECURRING_PAUSED', row, { reason, errorCode });
}

export type RunNowResult = { ok: true; profile: RecurringProfileView; generated: Generated[] } | { ok: false; error: AppError };

/**
 * D6: `run-now` as the caller. A save failure undoes the run, pauses the profile (`generation_failed`)
 * and comes back as `{ ok: false, error }` so the controller can answer 422 without rolling the pause back.
 */
export async function runNow(ctx: SalesCtx, id: string): Promise<RunNowResult> {
  await assertFeatureOn(ctx);
  const current = await lock(ctx, id);
  assertState(current, ['active'], 'run');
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
