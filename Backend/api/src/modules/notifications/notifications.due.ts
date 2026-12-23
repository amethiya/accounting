import type { GstReturnType, OutstandingSide } from '@books/shared';
import type { Pool, PoolClient } from 'pg';

import { addDays } from './notifications.dates.js';
import { requestDraft } from './notifications.events.js';
import * as recipients from './notifications.recipients.js';
import type { AlertDraft } from './notifications.types.js';
import * as requestsService from '../client-requests/client-requests.service.js';
import * as gstAlerts from '../gst/gst.alerts.service.js';
import * as followUps from '../reports/reports.followups.service.js';
import * as outstanding from '../reports/reports.outstanding.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';
import { setSessionVars } from '../tenancy/tenancy.session.js';

/**
 * T-2601 - the daily due-date check. For each active company, in its own transaction, it asks the owning modules what is
 * due and drafts alerts. Every draft's key contains the due date, so each due date is told once however often this runs.
 * Read-only over the books: nothing is posted, filed or sent to a customer.
 */

/** GST returns are announced this many days ahead, and once more when they are late. */
export const GST_LEAD_DAYS = 3;
/** A check that did not run for a few days still picks these up; anything older is on the lists already. */
const CATCH_UP_DAYS = 3;

const VIEW: Record<OutstandingSide, string[]> = {
  // `share` marks the people who deal with the other party: owner, accountant and (for customers) sales. Not data entry or auditors.
  receivable: ['reports.view', 'sales.view', 'sales.share'],
  payable: ['reports.view', 'purchase.view', 'purchase.share'],
};

/** A firm's unfiled clients per return and due date, added up over the whole scan so staff get one alert, not one per client. */
export class FirmGstTally {
  private readonly rows = new Map<string, { userId: string; firmId: string; returnType: GstReturnType; dueOn: string; late: boolean; count: number }>();

  add(userId: string, firmId: string, returnType: GstReturnType, dueOn: string, late: boolean): void {
    const key = [userId, firmId, returnType, dueOn].join('|');
    const row = this.rows.get(key) ?? { userId, firmId, returnType, dueOn, late, count: 0 };
    row.count += 1;
    this.rows.set(key, row);
  }

  drafts(): AlertDraft[] {
    return [...this.rows.values()].map((r) => ({
      userId: r.userId,
      companyId: null,
      caFirmId: r.firmId,
      kind: r.late ? 'practice_gst_overdue' : 'practice_gst_due',
      entityId: null,
      params: { returnType: r.returnType, dueOn: r.dueOn, count: r.count },
      link: { to: 'practiceClients', firmId: r.firmId },
      dedupeKey: `gst:firm:${r.firmId}:${r.returnType}:${r.dueOn}:${r.late ? 'late' : 'soon'}`,
    }));
  }
}

async function billCount(client: PoolClient, companyId: string, side: OutstandingSide, from: string, to: string): Promise<{ date: string; count: number }[]> {
  // The outstanding report's own figures, so the alert and the due-dates screen always agree.
  const res = await outstanding.dueDates({ client, companyId, actor: { userId: '' } }, { side, from, to, includeOverdue: false });
  return res.days.map((d) => ({ date: d.date, count: d.items.length }));
}

/** Everything due for one company. Starts in the company's session and ends in a platform one (ready to insert). */
export async function companyDueAlerts(client: PoolClient, companyId: string, today: string, firms: FirmGstTally): Promise<AlertDraft[]> {
  await setSessionVars(client, { userId: null, scopeType: 'company', companyId, partnerId: null, caFirmId: null });
  const from = addDays(today, -CATCH_UP_DAYS);
  const yesterday = addDays(today, -1);
  const tomorrow = addDays(today, 1);
  const requests = await requestsService.listDueForAlert(client, companyId, from, tomorrow);
  const calls = await followUps.listDueForAlert(client, companyId, from, today);
  const toPay = await billCount(client, companyId, 'payable', today, tomorrow);
  const late = await billCount(client, companyId, 'receivable', yesterday, yesterday);
  const returns = (await gstAlerts.unfiledReturns(client, companyId, today)).filter((r) => r.dueOn <= addDays(today, GST_LEAD_DAYS));
  await tenancyService.openJobPlatformSession(client);
  if (requests.length + calls.length + toPay.length + late.length + returns.length === 0) return [];

  const people = await tenancyService.listCompanyPeople(client, companyId);
  const own = recipients.clientSide(people);
  const drafts: AlertDraft[] = [];

  for (const r of requests) {
    for (const p of recipients.requestAudience(people, r.waitingOn, r.caFirmId, (x) => requestsService.mayBeAlerted(x.keys, r))) {
      drafts.push({ ...requestDraft(r, p), kind: 'request_due', dedupeKey: `request:due:${r.id}:${r.dueOn}` });
    }
  }
  for (const c of calls) {
    if (!people.some((p) => p.userId === c.assignedTo)) continue; // the person no longer works here
    drafts.push({
      userId: c.assignedTo,
      companyId,
      caFirmId: null,
      kind: 'follow_up_due',
      entityId: c.id,
      params: { party: c.partyName, dueOn: c.dueOn },
      link: { to: 'followUps', companyId },
      dedupeKey: `followup:${c.id}:${c.dueOn}`,
    });
  }
  const bills = (kind: 'bills_to_pay' | 'payments_overdue', side: OutstandingSide, days: { date: string; count: number }[]): void => {
    for (const d of days) {
      for (const p of recipients.holding(own, ...VIEW[side])) {
        drafts.push({
          userId: p.userId,
          companyId,
          caFirmId: null,
          kind,
          entityId: null,
          params: { count: d.count, dueOn: d.date },
          link: { to: side === 'payable' ? 'payables' : 'receivables', companyId },
          dedupeKey: `${kind}:${companyId}:${d.date}`,
        });
      }
    }
  };
  bills('bills_to_pay', 'payable', toPay);
  bills('payments_overdue', 'receivable', late);

  for (const r of returns) {
    const isLate = r.dueOn < today;
    for (const p of recipients.holding(own, 'gst.view', 'gst.edit')) {
      drafts.push({
        userId: p.userId,
        companyId,
        caFirmId: null,
        kind: isLate ? 'gst_overdue' : 'gst_due',
        entityId: null,
        params: { returnType: r.returnType, dueOn: r.dueOn },
        link: { to: 'gst', companyId },
        dedupeKey: `gst:${companyId}:${r.returnType}:${r.dueOn}:${isLate ? 'late' : 'soon'}`,
      });
    }
    for (const p of recipients.preferAssigned(recipients.holding(recipients.firmSide(people), 'gst.view', 'gst.edit'))) {
      firms.add(p.userId, p.via.scopeId, r.returnType, r.dueOn, isLate);
    }
  }
  return drafts;
}

export async function listCompanyIds(pool: Pool): Promise<string[]> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await tenancyService.openJobPlatformSession(client);
    const ids = await tenancyService.listActiveCompanyIds(client);
    await client.query('COMMIT');
    return ids;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
