import type { GstReturnType, NotificationKind, NotificationLink, NotificationParams, OutstandingSide } from '@books/shared';
import type { Pool, PoolClient } from 'pg';

import { addDays } from './notifications.dates.js';
import { requestDraft } from './notifications.events.js';
import * as recipients from './notifications.recipients.js';
import type { AlertDraft } from './notifications.types.js';
import * as cashPlan from '../cash-plan/cash-plan.service.js';
import * as requestsService from '../client-requests/client-requests.service.js';
import * as gstAlerts from '../gst/gst.alerts.service.js';
import * as notices from '../notices/notices.service.js';
import * as followUps from '../reports/reports.followups.service.js';
import * as outstanding from '../reports/reports.outstanding.service.js';
import * as smallSuppliers from '../small-suppliers/small-suppliers.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';
import { setSessionVars } from '../tenancy/tenancy.session.js';

/**
 * T-2601 - the daily due-date check. For each active company, in its own transaction, it asks the owning modules what is
 * due and drafts alerts. Every draft's key contains the due date, so each due date is told once however often this runs.
 * Read-only over the books: nothing is posted, filed or sent to a customer.
 */

/** GST returns are announced this many days ahead, and once more when they are late. */
export const GST_LEAD_DAYS = 3;
/** A small supplier's bill is announced this many days before its last day, and once more when it is late. */
export const SMALL_SUPPLIER_LEAD_DAYS = 3;
/** A tax notice is announced a week before its reply date, again two days before, and once more when it is late. */
export const NOTICE_LEAD_DAYS = [2, 7] as const;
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

/** The Monday of a day's week: money running short is told at most once a week. */
function weekOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

/** The first of the lead times that has begun, or `late`; null while the date is still far off. */
function noticeStage(today: string, replyBy: string): string | null {
  if (replyBy < today) return 'late';
  const lead = NOTICE_LEAD_DAYS.find((days) => replyBy <= addDays(today, days));
  return lead === undefined ? null : `soon${lead}`;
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
  const system = { client, companyId, actor: { userId: '' } };
  const lastDays = await smallSuppliers.lastDays(system, today, from, addDays(today, SMALL_SUPPLIER_LEAD_DAYS));
  const replies = await notices.dueBetween(system, from, addDays(today, Math.max(...NOTICE_LEAD_DAYS)));
  // No one is asking, so the plan is worked out with no permissions at all: it only reads.
  const lowOn = await cashPlan.firstLowDay({ ...system, via: { scopeType: 'company', scopeId: companyId }, permissions: new Set() });
  await tenancyService.openJobPlatformSession(client);
  if (requests.length + calls.length + toPay.length + late.length + returns.length + lastDays.length + replies.length === 0 && lowOn === null) return [];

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

  const tell = (to: { userId: string }[], kind: NotificationKind, entityId: string | null, params: NotificationParams, link: NotificationLink, dedupeKey: string): void => {
    for (const p of to) drafts.push({ userId: p.userId, companyId, caFirmId: null, kind, entityId, params, link, dedupeKey });
  };
  for (const d of lastDays) {
    const isLate = d.payBy < today;
    tell(
      recipients.workersOn(people, 'purchase.view', 'purchase.share'),
      isLate ? 'small_supplier_late' : 'small_supplier_due',
      null,
      { count: d.count, dueOn: d.payBy },
      { to: 'smallSuppliers', companyId },
      `small-supplier:${companyId}:${d.payBy}:${isLate ? 'late' : 'soon'}`,
    );
  }
  for (const n of replies) {
    const stage = noticeStage(today, n.replyBy);
    if (stage === null) continue;
    const able = recipients.workersOn(people, 'gst.view', 'gst.edit');
    const handler = people.filter((p) => p.userId === n.handlerId);
    tell(
      handler.length > 0 ? handler : able,
      stage === 'late' ? 'notice_late' : 'notice_due',
      n.id,
      { ref: n.code, title: n.subject, dueOn: n.replyBy },
      { to: 'notice', companyId, noticeId: n.id },
      `notice:${n.id}:${n.replyBy}:${stage}`,
    );
  }
  if (lowOn !== null) tell(recipients.workersOn(people, 'banking.view', 'banking.share'), 'cash_low', null, { dueOn: lowOn }, { to: 'cashPlan', companyId }, `cash-low:${companyId}:${weekOf(today)}`);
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
