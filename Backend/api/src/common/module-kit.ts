import type { CompanyFeatureKey, Paginated, ValidationCode } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { FastifyReply, FastifyRequest } from 'fastify';

import type { AUDIT_ACTIONS } from './audit-contract.js';
import { AppError } from './errors.js';
import { HTTP_STATUS } from './http.js';
import type { PermissionKey } from '../db/seeds/permission-matrix.js';
import * as accounting from '../modules/accounting/accounting.service.js';
import type { VoucherInput, VoucherLineInput } from '../modules/accounting/accounting.types.js';
import { recordOn } from '../modules/audit/audit.service.js';
import { requireCompanyScope } from '../modules/masters/masters.controller.js';
import * as reviewService from '../modules/review/review.service.js';
import type { ReviewCtx } from '../modules/review/review.types.js';
import * as settingsService from '../modules/settings/settings.service.js';

/**
 * What the specialist modules (fixed assets, loans, leads, payroll, projects, procurement, manufacturing, shop
 * billing, foreign currency) share: the off-by-default company switch, the request context, audit, optimistic
 * locking, short record codes and the voucher line builder. No business rule of any one module lives here.
 */
export type ModuleCtx = ReviewCtx;

/** Route `preValidation`: an acting company, and the feature switched on for it. Fail-closed on both. */
export function featureGuard(feature: CompanyFeatureKey) {
  return async function guard(request: FastifyRequest): Promise<void> {
    const rc = requireCompanyScope(request);
    if (!(await settingsService.isFeatureEnabled(rc.pg, rc.companyId, feature))) throw new AppError('MODULE_FEATURE_DISABLED');
  };
}

/** Route `preValidation` for a feature with no company switch: an acting company is all it needs. */
export async function companyGuard(request: FastifyRequest): Promise<void> {
  requireCompanyScope(request);
}

export async function moduleCtx(request: FastifyRequest): Promise<ModuleCtx> {
  const rc = requireCompanyScope(request);
  return reviewService.buildReviewCtx({
    client: rc.pg,
    companyId: rc.companyId,
    userId: rc.auth.userId,
    ip: request.ip,
    requestId: request.id,
    tenancy: rc.tenancy,
  });
}

/** One controller action: builds the context, calls the service and sends its answer. */
export function action<P = unknown, Q = unknown, B = unknown>(
  run: (ctx: ModuleCtx, input: { params: P; query: Q; body: B }) => Promise<unknown>,
  status: number = HTTP_STATUS.OK,
) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const ctx = await moduleCtx(request);
    const result = await run(ctx, { params: request.params as P, query: request.query as Q, body: request.body as B });
    return reply.status(status).send(result);
  };
}

export async function auditModule(
  ctx: ModuleCtx,
  auditAction: (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS],
  entityType: string,
  entityId: string,
  summary: Record<string, unknown>,
): Promise<void> {
  await recordOn(ctx.client, { action: auditAction, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType, entityId, summary }, ctx.actor);
}

export function found<T>(row: T | null | undefined): T {
  if (row === null || row === undefined) throw new AppError('MODULE_RECORD_NOT_FOUND');
  return row;
}

export function assertRecordVersion(current: number, expected: number): void {
  if (current !== expected) throw new AppError('MODULE_VERSION_CONFLICT', { current });
}

export function assertState(ok: boolean): void {
  if (!ok) throw new AppError('MODULE_STATE_INVALID');
}

/** Turns a unique-index violation on a name or code into the translated refusal. */
export async function uniqueName<T>(name: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if ((error as { code?: string }).code === '23505') throw new AppError('MODULE_NAME_TAKEN', { name });
    throw error;
  }
}

/** The next short record code of a kind, e.g. `FA-00012`. Gaps are allowed: these are not GST document numbers. */
export async function nextCode(ctx: Pick<ModuleCtx, 'client' | 'companyId'>, prefix: string): Promise<string> {
  const { rows } = await ctx.client.query<{ last_value: number }>(
    `INSERT INTO module_counters (company_id, prefix, last_value) VALUES ($1, $2, 1)
     ON CONFLICT (company_id, prefix) DO UPDATE SET last_value = module_counters.last_value + 1
     RETURNING last_value`,
    [ctx.companyId, prefix],
  );
  return `${prefix}-${String(rows[0]!.last_value).padStart(5, '0')}`;
}

export interface PageQuery {
  page: number;
  pageSize: number;
}

export function toPage<T>(q: PageQuery, data: T[], total: number): Paginated<T> {
  return { data, page: q.page, pageSize: q.pageSize, total, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) };
}

/** `count(*) OVER ()` paging: the caller's SQL must select `total_rows`. */
export async function pageQuery<R, T>(ctx: Pick<ModuleCtx, 'client'>, q: PageQuery, sql: string, params: unknown[], map: (row: R) => T): Promise<Paginated<T>> {
  const n = params.length;
  const { rows } = await ctx.client.query<R & { total_rows: string }>(`${sql} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, (q.page - 1) * q.pageSize]);
  return toPage(q, rows.map(map), Number(rows[0]?.total_rows ?? '0'));
}

/** `%term%` with LIKE wildcards escaped, or null for no search. */
export const likeTerm = (search: string | undefined): string | null => (search ? `%${search.replace(/[\\%_]/g, '\\$&')}%` : null);

export const isoTime = (v: Date | string): string => new Date(v).toISOString();
export const money = (v: Decimal.Value): string => new Decimal(v).toFixed(2, Decimal.ROUND_HALF_UP);

/** Whole days from `from` to `to`; below zero when `to` is earlier. */
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export interface PostingLine {
  ledgerId: string;
  /** Positive = debit, negative = credit. */
  amount: Decimal.Value;
  narration?: string | null;
  projectId?: string | null;
}

/** Signed amounts to voucher lines; zero lines are dropped. Balance is checked by the posting engine, never here. */
export function voucherLines(lines: PostingLine[]): VoucherLineInput[] {
  return lines
    .map((l) => ({ ...l, value: new Decimal(money(l.amount)) }))
    .filter((l) => !l.value.isZero())
    .map((l) => ({
      ledgerId: l.ledgerId,
      debit: l.value.gt(0) ? l.value.toFixed(2) : '0.00',
      credit: l.value.lt(0) ? l.value.abs().toFixed(2) : '0.00',
      narration: l.narration ?? null,
      ...(l.projectId !== undefined ? { projectId: l.projectId } : {}),
    }));
}

/**
 * The review gate every specialist posting passes: a company whose entries must be reviewed refuses a direct post
 * exactly as it does for a hand-written journal.
 */
export async function assertMayPost(ctx: ModuleCtx): Promise<void> {
  await reviewService.assertDirectPostAllowed(ctx, 'manual_voucher');
}

export async function assertMayVoid(ctx: ModuleCtx): Promise<void> {
  await reviewService.assertPostedChangeAllowed(ctx, 'manual_voucher');
}

/** Undoes an entry this module posted. Nothing happens when the record never posted one. */
export async function undoVoucher(ctx: ModuleCtx, module: string, voucherId: string | null, reason: string): Promise<void> {
  if (!voucherId) return;
  const voucher = await accounting.getVoucher(ctx, voucherId);
  await accounting.voidVoucher(ctx, voucherId, { expectedVersion: voucher.version, reason, viaSourceModule: module });
}

/** For a call that does more than its route's permission covers, such as creating a record that also posts an entry. */
export function requirePermission(ctx: Pick<ModuleCtx, 'permissions'>, permission: PermissionKey): void {
  if (!ctx.permissions.has(permission)) throw new AppError('RBAC_PERMISSION_MISSING', { permission });
}

/** Points a refusal at one field of the request. */
export const fieldError = (path: string, code: ValidationCode): AppError => new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { [path]: [{ code }] } });

type Db = Pick<ModuleCtx, 'client' | 'companyId'>;
/** Rows of a query, camelCased by its own column aliases. */
export async function many<T>(db: Pick<ModuleCtx, 'client'>, sql: string, params: unknown[]): Promise<T[]> {
  return (await db.client.query(sql, params)).rows as T[];
}
export async function one<T>(db: Pick<ModuleCtx, 'client'>, sql: string, params: unknown[]): Promise<T | null> {
  return (await many<T>(db, sql, params))[0] ?? null;
}
/** Inserts one company row. Table and column names come from the module's own code, never from a request. */
export async function insertRow(db: Db, table: string, values: Record<string, unknown>): Promise<string> {
  const cols = Object.keys(values);
  const row = await one<{ id: string }>(
    db,
    `INSERT INTO ${table} (company_id, ${cols.join(', ')}) VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(', ')}) RETURNING id`,
    [db.companyId, ...Object.values(values)],
  );
  return row!.id;
}
/** Updates one company row and moves its version on. */
export async function updateRow(db: Db, table: string, id: string, values: Record<string, unknown>): Promise<void> {
  const cols = Object.keys(values);
  await db.client.query(
    `UPDATE ${table} SET ${[...cols.map((c, i) => `${c} = $${i + 3}`), 'version = version + 1', 'updated_at = now()'].join(', ')} WHERE company_id = $1 AND id = $2`,
    [db.companyId, id, ...Object.values(values)],
  );
}
/** Serialises work that reads and then writes the same record or register. */
export async function lockOn(db: Db, what: string): Promise<void> {
  await db.client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${what}:${db.companyId}`]);
}

export type { VoucherInput };
