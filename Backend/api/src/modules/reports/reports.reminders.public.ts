import type { PoolClient } from 'pg';

import * as repository from './reports.reminders.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { pool } from '../../db/client.js';
import { recordOn } from '../audit/audit.service.js';
import { setSessionVars } from '../tenancy/tenancy.session.js';

/**
 * T-1712 D6: what the mail worker may do with a reminder. The worker has no request, so each call runs in its own
 * company-scoped transaction acting as the reminder's creator (the audit actor). Nothing about the message
 * (recipients, subject, body) is read here beyond the creator id and the status, and nothing is logged.
 */

async function inCompanyTx<T>(companyId: string, userId: string | null, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await setSessionVars(client, { userId, scopeType: 'company', companyId, partnerId: null, caFirmId: null });
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

/** The worker's check: send only a reminder that still exists and is `queued`. */
export async function shouldDeliverReminder(companyId: string, reminderId: string): Promise<boolean> {
  return inCompanyTx(companyId, null, async (client) => (await repository.findById(client, companyId, reminderId))?.status === 'queued');
}

async function finish(companyId: string, reminderId: string, outcome: { kind: 'sent' } | { kind: 'failed'; failureCode: string }): Promise<void> {
  await inCompanyTx(companyId, null, async (client) => {
    const row = await repository.findById(client, companyId, reminderId);
    if (!row || row.status !== 'queued') return;
    const moved = outcome.kind === 'sent' ? await repository.markSent(client, companyId, reminderId) : await repository.markFailed(client, companyId, reminderId, outcome.failureCode);
    if (!moved) return;
    await recordOn(
      client,
      {
        action: outcome.kind === 'sent' ? AUDIT_ACTIONS.PAYMENT_REMINDER_SENT : AUDIT_ACTIONS.PAYMENT_REMINDER_FAILED,
        scopeType: 'company',
        scopeId: companyId,
        companyId,
        entityType: 'payment_reminder',
        entityId: reminderId,
        summary: { partyId: row.partyId, ...(outcome.kind === 'failed' ? { failureCode: outcome.failureCode } : {}) },
      },
      { userId: row.createdBy },
    );
  });
}

export const markReminderSent = (companyId: string, reminderId: string): Promise<void> => finish(companyId, reminderId, { kind: 'sent' });

/** After the queue's final attempt: the error NAME only (never a message, which could carry an address). */
export const markReminderFailed = (companyId: string, reminderId: string, failureCode: string): Promise<void> =>
  finish(companyId, reminderId, { kind: 'failed', failureCode });
