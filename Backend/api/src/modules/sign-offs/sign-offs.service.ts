import { gstPeriod, isPeriodAllowed, periodRange } from '@books/shared';
import type {
  AskSignOffBody,
  PracticeSignOffListQuery,
  SignOffChoices,
  SignOffDetailView,
  SignOffFigures,
  SignOffKind,
  SignOffListQuery,
  SignOffListResponse,
  SignOffPreview,
  SignOffView,
} from '@books/shared';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';

import { signOffEvents } from './sign-offs.events.js';
import * as repo from './sign-offs.repository.js';
import type { SignOffRow } from './sign-offs.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import * as yearAccounts from '../accounting/accounting.sign-off.service.js';
import { recordOn } from '../audit/audit.service.js';
import type { ClientRequestCtx } from '../client-requests/client-requests.types.js';
import { reachableCompanies, type FirmCtx } from '../customer-portal/customer-portal.practice.service.js';
import * as gst from '../gst/gst.sign-off.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * Sign-off. The accounting firm sends the figures of a finished year or GST return; the customer reads and approves them.
 * An approval counts only while the books still give the same figures: every read and a daily check compare them again, and
 * a difference ends the sign-off. Nothing here posts, files or blocks anything.
 */
export type SignOffCtx = ClientRequestCtx;

const todayIst = (): string => new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
const isPractice = (ctx: SignOffCtx): boolean => ctx.via.scopeType === 'ca_firm';
const has = (ctx: SignOffCtx, key: PermissionKey): boolean => ctx.permissions.has(key);
const canAsk = (ctx: SignOffCtx): boolean => isPractice(ctx) && has(ctx, 'portal.approve');

function assertPractice(ctx: SignOffCtx, kind?: SignOffKind): void {
  if (!isPractice(ctx)) throw new AppError('SIGN_OFF_PRACTICE_ONLY');
  if (!kind) return;
  const needed: PermissionKey = kind === 'year_accounts' ? 'reports.view' : 'gst.view';
  if (!has(ctx, needed)) throw new AppError('RBAC_PERMISSION_MISSING', { permission: needed });
}
function assertClient(ctx: SignOffCtx): void {
  if (ctx.via.scopeType !== 'company') throw new AppError('SIGN_OFF_CLIENT_ONLY');
}

// ------------------------------------------------------------------ the figures

interface Current extends SignOffPreview {
  hash: string;
}
type Reader = { client: PoolClient; companyId: string; actor: { userId: string; ip: string; requestId: string } };
const readerOf = (client: PoolClient, companyId: string, actor?: { userId: string; ip?: string; requestId?: string }): Reader => ({
  client,
  companyId,
  actor: { userId: actor?.userId ?? '', ip: actor?.ip ?? '', requestId: actor?.requestId ?? '' },
});

/** The figures as the books stand now, and a hash of everything that must not move under an approval. */
async function currentFigures(r: Reader, kind: SignOffKind, period: string): Promise<Current> {
  let made: { figures: SignOffFigures; facts: unknown };
  let dates: { dateFrom: string; dateTo: string };
  if (kind === 'year_accounts') {
    const year = (await yearAccounts.endedYears(r)).find((y) => y.startDate === period);
    if (!year) throw new AppError('SIGN_OFF_PERIOD_INVALID');
    dates = { dateFrom: year.startDate, dateTo: year.endDate };
    made = await yearAccounts.yearFigures(r, year);
  } else {
    if (!gstPeriod.safeParse(period).success || !isPeriodAllowed(period, todayIst()) || periodRange(period).to >= todayIst()) throw new AppError('SIGN_OFF_PERIOD_INVALID');
    const range = periodRange(period);
    dates = { dateFrom: range.from, dateTo: range.to };
    made = await gst.returnFigures(r, kind, period);
  }
  return { ...dates, figures: made.figures, hash: createHash('sha256').update(JSON.stringify(made.facts)).digest('hex') };
}

/** False when the books no longer give the figures that were sent. */
async function stillHolds(r: Reader, row: SignOffRow): Promise<boolean> {
  try {
    return (await currentFigures(r, row.kind, row.period)).hash === row.figuresHash;
  } catch (error) {
    // The figures cannot be worked out any more, such as after the GST number was removed: that is a change too.
    if (error instanceof AppError) return false;
    throw error;
  }
}

async function audit(ctx: { client: PoolClient; companyId: string; actor?: SignOffCtx['actor'] }, action: string, row: Pick<SignOffRow, 'id' | 'kind' | 'period' | 'figuresHash'>, extra: Record<string, unknown> = {}): Promise<void> {
  await recordOn(
    ctx.client,
    { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'sign_off', entityId: row.id, summary: { kind: row.kind, period: row.period, figuresHash: row.figuresHash, ...extra } },
    ctx.actor,
  );
}

/** Ends the ones whose figures changed. Returns those it ended. */
async function endChanged(client: PoolClient, companyId: string, rows: SignOffRow[]): Promise<SignOffRow[]> {
  const ended: SignOffRow[] = [];
  for (const row of rows) {
    if (await stillHolds(readerOf(client, companyId), row)) continue;
    if (!(await repo.end(client, companyId, row.id, 'outdated'))) continue;
    // Nobody did this by hand, so it carries no name.
    await audit({ client, companyId }, AUDIT_ACTIONS.SIGN_OFF_OUTDATED, row, { wasApproved: row.status === 'approved' });
    ended.push(row);
  }
  return ended;
}

/** An approval older than this is history: the return is long filed and the check would only cost time. */
const RECHECK_MONTHS = 18;
const recheckSince = (): Date => {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() - RECHECK_MONTHS);
  return d;
};

async function refresh(ctx: SignOffCtx): Promise<void> {
  for (const row of await endChanged(ctx.client, ctx.companyId, await repo.listLive(ctx.client, ctx.companyId, recheckSince()))) {
    signOffEvents.emit(ctx.client, { kind: 'outdated', companyId: ctx.companyId, signOffId: row.id });
  }
}

/** For the daily check, in the company's session: what just lapsed, and what still waits for an answer. */
export async function dailyCheck(client: PoolClient, companyId: string): Promise<{ outdated: SignOffRow[]; waiting: SignOffRow[] }> {
  const live = await repo.listLive(client, companyId, recheckSince());
  if (live.length === 0) return { outdated: [], waiting: [] };
  const outdated = await endChanged(client, companyId, live);
  return { outdated, waiting: live.filter((r) => r.status === 'waiting' && !outdated.includes(r)) };
}

export const findForAlert = (client: PoolClient, companyId: string, id: string): Promise<SignOffRow | null> => repo.find(client, companyId, id);
export type { SignOffRow };

// ------------------------------------------------------------------ reads

function viewOf(r: SignOffRow): SignOffView {
  return {
    id: r.id,
    company: { id: r.companyId, name: r.companyName },
    kind: r.kind,
    period: r.period,
    dateFrom: r.dateFrom,
    dateTo: r.dateTo,
    status: r.status,
    approvalVoid: r.approvalVoid,
    message: r.message,
    dueOn: r.dueOn,
    firmName: r.firmName,
    requestedByName: r.requestedByName,
    requestedAt: r.requestedAt.toISOString(),
    decidedByName: r.decidedByName,
    decidedAt: r.decidedAt?.toISOString() ?? null,
    decisionNote: r.decisionNote,
    endedAt: r.endedAt?.toISOString() ?? null,
  };
}

export async function list(ctx: SignOffCtx, q: SignOffListQuery): Promise<SignOffListResponse> {
  await refresh(ctx);
  const { rows, total, counts } = await repo.list(ctx.client, [ctx.companyId], q);
  return { ...tenancyService.toPaginated(rows.map(viewOf), total, q.page, q.pageSize), counts, can: { ask: canAsk(ctx) } };
}

export async function detail(ctx: SignOffCtx, id: string): Promise<SignOffDetailView> {
  await refresh(ctx);
  const row = await repo.find(ctx.client, ctx.companyId, id);
  if (!row) throw new AppError('SIGN_OFF_NOT_FOUND');
  return {
    ...viewOf(row),
    figures: await repo.findFigures(ctx.client, ctx.companyId, id),
    can: {
      decide: !isPractice(ctx) && has(ctx, 'portal.edit') && row.status === 'waiting',
      cancel: canAsk(ctx) && row.status === 'waiting',
      askAgain: canAsk(ctx) && ['changes_asked', 'cancelled', 'outdated'].includes(row.status),
    },
  };
}

/** Every customer this person of the firm can reach. The figures are compared when one is opened, and once a day. */
export async function practiceList(ctx: FirmCtx, q: PracticeSignOffListQuery): Promise<SignOffListResponse> {
  const reach = await reachableCompanies(ctx);
  const { rows, total, counts } = await repo.list(ctx.client, q.companyId ? reach.filter((id) => id === q.companyId) : reach, q);
  return { ...tenancyService.toPaginated(rows.map(viewOf), total, q.page, q.pageSize), counts, can: { ask: ctx.permissions.has('portal.approve') } };
}

// ------------------------------------------------------------------ the accountant

export async function choices(ctx: SignOffCtx): Promise<SignOffChoices> {
  assertPractice(ctx);
  const r = readerOf(ctx.client, ctx.companyId, ctx.actor);
  return {
    years: has(ctx, 'reports.view') ? (await yearAccounts.endedYears(r)).map((y) => ({ period: y.startDate, label: y.label })) : [],
    gstPeriods: has(ctx, 'gst.view') ? await gst.endedPeriods(r, todayIst()) : [],
  };
}

export async function preview(ctx: SignOffCtx, body: { kind: SignOffKind; period: string }): Promise<SignOffPreview> {
  assertPractice(ctx, body.kind);
  const { figures, dateFrom, dateTo } = await currentFigures(readerOf(ctx.client, ctx.companyId, ctx.actor), body.kind, body.period);
  return { figures, dateFrom, dateTo };
}

export async function ask(ctx: SignOffCtx, body: AskSignOffBody): Promise<SignOffDetailView> {
  assertPractice(ctx, body.kind);
  if (body.dueOn !== undefined && body.dueOn < todayIst()) throw new AppError('SIGN_OFF_DUE_DATE_PAST');
  await refresh(ctx);
  const current = await currentFigures(readerOf(ctx.client, ctx.companyId, ctx.actor), body.kind, body.period);
  const id = await repo.insert(ctx.client, {
    companyId: ctx.companyId,
    caFirmId: ctx.via.scopeId!,
    kind: body.kind,
    period: body.period,
    dateFrom: current.dateFrom,
    dateTo: current.dateTo,
    figures: current.figures,
    hash: current.hash,
    message: body.message || null,
    dueOn: body.dueOn ?? null,
    userId: ctx.actor.userId,
  });
  if (id === null) throw new AppError('SIGN_OFF_ALREADY_ASKED');
  await audit(ctx, AUDIT_ACTIONS.SIGN_OFF_ASKED, { id, kind: body.kind, period: body.period, figuresHash: current.hash });
  signOffEvents.emit(ctx.client, { kind: 'asked', companyId: ctx.companyId, signOffId: id });
  return detail(ctx, id);
}

async function lockWaiting(ctx: SignOffCtx, id: string): Promise<SignOffRow> {
  const row = await repo.find(ctx.client, ctx.companyId, id, true);
  if (!row) throw new AppError('SIGN_OFF_NOT_FOUND');
  if (row.status === 'outdated') throw new AppError('SIGN_OFF_FIGURES_CHANGED');
  if (row.status !== 'waiting') throw new AppError('SIGN_OFF_STATE_INVALID');
  return row;
}

export async function cancel(ctx: SignOffCtx, id: string): Promise<SignOffDetailView> {
  assertPractice(ctx);
  const row = await lockWaiting(ctx, id);
  await repo.end(ctx.client, ctx.companyId, id, 'cancelled');
  await audit(ctx, AUDIT_ACTIONS.SIGN_OFF_CANCELLED, row);
  return detail(ctx, id);
}

// ------------------------------------------------------------------ the customer

export async function approve(ctx: SignOffCtx, id: string): Promise<SignOffDetailView> {
  assertClient(ctx);
  const row = await lockWaiting(ctx, id);
  // Never an approval of figures that are not the ones in the books. The next read ends the sign-off and tells everyone.
  if (!(await stillHolds(readerOf(ctx.client, ctx.companyId, ctx.actor), row))) throw new AppError('SIGN_OFF_FIGURES_CHANGED');
  await repo.decide(ctx.client, ctx.companyId, id, { status: 'approved', note: null, userId: ctx.actor.userId });
  await audit(ctx, AUDIT_ACTIONS.SIGN_OFF_APPROVED, row);
  signOffEvents.emit(ctx.client, { kind: 'approved', companyId: ctx.companyId, signOffId: id });
  return detail(ctx, id);
}

export async function askChanges(ctx: SignOffCtx, id: string, note: string): Promise<SignOffDetailView> {
  assertClient(ctx);
  const row = await lockWaiting(ctx, id);
  await repo.decide(ctx.client, ctx.companyId, id, { status: 'changes_asked', note, userId: ctx.actor.userId });
  await audit(ctx, AUDIT_ACTIONS.SIGN_OFF_CHANGES_ASKED, row, { note });
  signOffEvents.emit(ctx.client, { kind: 'changes_asked', companyId: ctx.companyId, signOffId: id });
  return detail(ctx, id);
}
