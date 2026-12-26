import type { AuditLockBody, AuditLockItem, AuditLockView, AuditPasswordBody, AuditUnlockBody } from '@books/shared';

import * as accounting from './accounting.service.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { auditModule, found, insertRow, many, one, requirePermission, type ModuleCtx } from '../../common/module-kit.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { clearAuditPasswordTries, countAuditPasswordTry } from '../../lib/session-events.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * T-6506: the auditor's lock, `/api/v1/accounting/audit-lock`. The password is the authority here: anyone who can see the
 * books may use it, an auditor's read-only login included. Setting the first one takes someone who approves entries.
 */
const MAX_TRIES = 5;
const WAIT_MINUTES = 15;

async function assertPassword(ctx: ModuleCtx, password: string): Promise<void> {
  const row = await one<{ hash: string }>(ctx, `SELECT password_hash AS hash FROM audit_passwords WHERE company_id = $1`, [ctx.companyId]);
  if (!row) throw new AppError('ACCOUNTING_AUDIT_PASSWORD_MISSING');
  if ((await countAuditPasswordTry(ctx.companyId, WAIT_MINUTES * 60)) > MAX_TRIES) throw new AppError('ACCOUNTING_AUDIT_PASSWORD_BLOCKED', { minutes: WAIT_MINUTES });
  if (!(await verifyPassword(row.hash, password))) throw new AppError('ACCOUNTING_AUDIT_PASSWORD_WRONG');
  await clearAuditPasswordTries(ctx.companyId);
}

const isSupport = (ctx: ModuleCtx): boolean => ctx.via.scopeType === 'platform';

export async function get(ctx: ModuleCtx): Promise<AuditLockView> {
  const password = await one<{ setBy: AuditLockItem['lockedBy']; setAt: Date }>(
    ctx,
    `SELECT p.set_at AS "setAt", CASE WHEN u.id IS NOT NULL THEN json_build_object('id', u.id, 'name', u.full_name) END AS "setBy"
       FROM audit_passwords p LEFT JOIN users u ON u.id = p.set_by WHERE p.company_id = $1`,
    [ctx.companyId],
  );
  const locks = await many<Omit<AuditLockItem, 'lockedAt'> & { lockedAt: Date }>(
    ctx,
    `SELECT a.id, a.kind, a.through_date::text AS "throughDate", a.note, a.locked_at AS "lockedAt",
            CASE WHEN g.id IS NOT NULL THEN json_build_object('id', g.id, 'name', g.name) END AS ledger,
            CASE WHEN v.id IS NOT NULL THEN json_build_object('id', v.id, 'number', v.number, 'date', v.voucher_date) END AS voucher,
            CASE WHEN u.id IS NOT NULL THEN json_build_object('id', u.id, 'name', u.full_name) END AS "lockedBy"
       FROM audit_locks a LEFT JOIN ledgers g ON g.id = a.ledger_id LEFT JOIN vouchers v ON v.id = a.voucher_id LEFT JOIN users u ON u.id = a.locked_by
      WHERE a.company_id = $1 AND a.released_at IS NULL
      ORDER BY a.kind = 'date' DESC, a.kind, g.name, v.voucher_date DESC`,
    [ctx.companyId],
  );
  return {
    password: password ? { setBy: password.setBy, setAt: password.setAt.toISOString() } : null,
    canReset: isSupport(ctx),
    locks: locks.map((l) => ({ ...l, lockedAt: l.lockedAt.toISOString() })),
  };
}

export async function setPassword(ctx: ModuleCtx, body: AuditPasswordBody): Promise<AuditLockView> {
  // The settings row is held, so two first passwords cannot both be the first.
  await accounting.holdBooks(ctx);
  const exists = await one(ctx, `SELECT 1 FROM audit_passwords WHERE company_id = $1`, [ctx.companyId]);
  if (exists) await assertPassword(ctx, body.current ?? '');
  else requirePermission(ctx, 'accounting.approve');
  await ctx.client.query(
    `INSERT INTO audit_passwords (company_id, password_hash, set_by) VALUES ($1, $2, $3)
     ON CONFLICT (company_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, set_by = EXCLUDED.set_by, set_at = now()`,
    [ctx.companyId, await hashPassword(body.next), ctx.actor.userId],
  );
  await auditModule(ctx, AUDIT_ACTIONS.ACCOUNTING_AUDIT_PASSWORD_SET, 'audit_lock', ctx.companyId, { changed: exists !== null });
  return get(ctx);
}

/** A forgotten password: only our own support staff can remove it. What is locked stays locked. */
export async function resetPassword(ctx: ModuleCtx): Promise<AuditLockView> {
  if (!isSupport(ctx)) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'accounting.approve' });
  await ctx.client.query(`DELETE FROM audit_passwords WHERE company_id = $1`, [ctx.companyId]);
  await clearAuditPasswordTries(ctx.companyId);
  await auditModule(ctx, AUDIT_ACTIONS.ACCOUNTING_AUDIT_PASSWORD_RESET, 'audit_lock', ctx.companyId, {});
  return get(ctx);
}

/** Locks. Locking the books or a ledger again moves its day, back or forward; the old row stays as history. */
export async function lock(ctx: ModuleCtx, body: AuditLockBody): Promise<AuditLockView> {
  await assertPassword(ctx, body.password);
  // Waits for entries being written, and makes later ones see the lock.
  await accounting.holdBooks(ctx);
  const ledgerId = body.kind === 'ledger' ? body.ledgerId : null;
  const voucherId = body.kind === 'voucher' ? body.voucherId : null;
  const throughDate = body.kind === 'voucher' ? null : body.throughDate;
  if (ledgerId && (await mastersService.listReportLedgers(ctx.client, ctx.companyId, [ledgerId])).length === 0) throw new AppError('ACCOUNTING_LEDGER_NOT_FOUND');
  if (voucherId && (await accounting.getVoucher(ctx, voucherId)).status !== 'posted') throw new AppError('ACCOUNTING_AUDIT_VOUCHER_NOT_POSTED');
  await ctx.client.query(
    `UPDATE audit_locks SET released_at = now(), released_by = $2
      WHERE company_id = $1 AND kind = $3 AND released_at IS NULL AND ledger_id IS NOT DISTINCT FROM $4::uuid AND voucher_id IS NOT DISTINCT FROM $5::uuid`,
    [ctx.companyId, ctx.actor.userId, body.kind, ledgerId, voucherId],
  );
  const id = await insertRow(ctx, 'audit_locks', { kind: body.kind, through_date: throughDate, ledger_id: ledgerId, voucher_id: voucherId, note: body.note, locked_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.ACCOUNTING_AUDIT_LOCKED, 'audit_lock', id, { kind: body.kind, throughDate, ledgerId, voucherId });
  return get(ctx);
}

export async function unlock(ctx: ModuleCtx, id: string, body: AuditUnlockBody): Promise<AuditLockView> {
  await assertPassword(ctx, body.password);
  const row = found(
    await one<{ kind: string }>(ctx, `UPDATE audit_locks SET released_at = now(), released_by = $3 WHERE company_id = $1 AND id = $2 AND released_at IS NULL RETURNING kind`, [ctx.companyId, id, ctx.actor.userId]),
  );
  await auditModule(ctx, AUDIT_ACTIONS.ACCOUNTING_AUDIT_UNLOCKED, 'audit_lock', id, { kind: row.kind });
  return get(ctx);
}
