import { z } from 'zod';

import { isoDay, optionalText } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-6506: the auditor's lock. Books up to a day, one ledger up to a day, or one voucher are closed with a password, apart
 * from the period lock that anyone who approves entries can move. Only the password opens them again.
 */
export const AUDIT_LOCK_KINDS = ['date', 'ledger', 'voucher'] as const;
export const auditLockKind = z.enum(AUDIT_LOCK_KINDS);
export type AuditLockKind = z.infer<typeof auditLockKind>;

export const AUDIT_PASSWORD_MIN = 6;
const newPassword = z.string().min(AUDIT_PASSWORD_MIN, VALIDATION_CODES.TOO_SHORT).max(200, VALIDATION_CODES.TOO_LONG);
const password = z.string().min(1, VALIDATION_CODES.REQUIRED).max(200, VALIDATION_CODES.TOO_LONG);

/** `current` is needed once there is one. */
export const auditPasswordBody = z.object({ current: password.optional(), next: newPassword }).strict();
export type AuditPasswordBody = z.infer<typeof auditPasswordBody>;

export const auditLockBody = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('date'), throughDate: isoDay, note: optionalText(300), password }).strict(),
  z.object({ kind: z.literal('ledger'), ledgerId: z.string().uuid(), throughDate: isoDay, note: optionalText(300), password }).strict(),
  z.object({ kind: z.literal('voucher'), voucherId: z.string().uuid(), note: optionalText(300), password }).strict(),
]);
export type AuditLockBody = z.infer<typeof auditLockBody>;
export const auditUnlockBody = z.object({ password }).strict();
export type AuditUnlockBody = z.infer<typeof auditUnlockBody>;

const person = z.object({ id: z.string().uuid(), name: z.string() });
export const auditLockItem = z.object({
  id: z.string().uuid(),
  kind: auditLockKind,
  throughDate: z.string().nullable(),
  ledger: person.nullable(),
  voucher: z.object({ id: z.string().uuid(), number: z.string().nullable(), date: z.string() }).nullable(),
  note: z.string().nullable(),
  lockedBy: person.nullable(),
  lockedAt: z.string(),
});
export type AuditLockItem = z.infer<typeof auditLockItem>;
export const auditLockView = z.object({
  password: z.object({ setBy: person.nullable(), setAt: z.string() }).nullable(),
  /** Our own support staff, who can remove a forgotten password when the company asks. */
  canReset: z.boolean(),
  locks: z.array(auditLockItem),
});
export type AuditLockView = z.infer<typeof auditLockView>;
