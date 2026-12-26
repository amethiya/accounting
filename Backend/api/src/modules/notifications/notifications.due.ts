import { isMonthItemDone, type GstReturnType, type NotificationKind, type NotificationLink, type NotificationParams, type OutstandingSide } from '@books/shared';
import type { Pool, PoolClient } from 'pg';

import { addDays } from './notifications.dates.js';
import { monthDrafts, requestDraft, signOffDrafts } from './notifications.events.js';
import * as recipients from './notifications.recipients.js';
import type { AlertDraft } from './notifications.types.js';
import * as memos from '../accounting/accounting.memos.service.js';
import * as cheques from '../banking/banking.cheques.service.js';
import * as cashPlan from '../cash-plan/cash-plan.service.js';
import * as requestsService from '../client-requests/client-requests.service.js';
import { isReminderDay, monthsOf } from '../customer-portal/customer-portal.months.service.js';
import * as gstAlerts from '../gst/gst.alerts.service.js';
import * as notices from '../notices/notices.service.js';
import * as followUps from '../reports/reports.followups.service.js';
import * as outstanding from '../reports/reports.outstanding.service.js';
import * as signOffs from '../sign-offs/sign-offs.service.js';
import * as smallSuppliers from '../small-suppliers/small-suppliers.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';
import { setSessionVars } from '../tenancy/tenancy.session.js';

/**
 * T-2601 - the daily due-date check. For each active company, in its own transaction, it asks the owning modules what is
 * due and drafts alerts. Every draft's key contains the due date, so each due date is told once however often this runs.
 * Read-only over the books: nothing is posted, filed or sent to a customer. A sign-off whose figures changed is ended here.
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

/** What concerns many clients of a firm, added up over the whole scan so staff get one alert, not one per client. */
export class FirmTally {
  private readonly rows = new Map<string, { userId: string; firmId: string; returnType: GstReturnType; dueOn: string; late: boolean; count: number }>();

  private readonly papers = new Map<string, { userId: string; firmId: string; count: number }>();

  /** One more customer whose monthly papers are late. */
  addLatePapers(userId: string, firmId: string): void {
    const row = this.papers.get(`${userId}|${firmId}`) ?? { userId, firmId, count: 0 };
    row.count += 1;
    this.papers.set(`${userId}|${firmId}`, row);
  }

  add(userId: string, firmId: string, returnType: GstReturnType, dueOn: string, late: boolean): void {
    const key = [userId, firmId, returnType, dueOn].join('|');
    const row = this.rows.get(key) ?? { userId, firmId, returnType, dueOn, late, count: 0 };
    row.count += 1;
    this.rows.set(key, row);
  }

  drafts(today: string): AlertDraft[] {
    const papers: AlertDraft[] = [...this.papers.values()].map((r) => ({
      userId: r.userId,
      companyId: null,
      caFirmId: r.firmId,
      kind: 'practice_months_late',
      entityId: null,
      params: { count: r.count },
      link: { to: 'practiceMonths', firmId: r.firmId },
      dedupeKey: `months:firm:${r.firmId}:${today}`,
    }));
    const returns: AlertDraft[] = [...this.rows.values()].map((r) => ({
      userId: r.userId,
      companyId: null,
      caFirmId: r.firmId,
      kind: r.late ? 'practice_gst_overdue' : 'practice_gst_due',
      entityId: null,
      params: { returnType: r.returnType, dueOn: r.dueOn, count: r.count },
      link: { to: 'practiceClients', firmId: r.firmId },
      dedupeKey: `gst:firm:${r.firmId}:${r.returnType}:${r.dueOn}:${r.late ? 'late' : 'soon'}`,
    }));
    return [...returns, ...papers];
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
export async function companyDueAlerts(client: PoolClient, companyId: string, today: string, firms: FirmTally): Promise<AlertDraft[]> {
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
  const chequeDays = await cheques.waitingCheques(client, companyId, from, tomorrow);
  const memosDue = await memos.remindersBetween(system, from, today);
  // No one is asking, so the plan is worked out with no permissions at all: it only reads.
  const lowOn = await cashPlan.firstLowDay({ ...system, via: { scopeType: 'company', scopeId: companyId }, permissions: new Set() });
  const signOff = await signOffs.dailyCheck(client, companyId);
  const toSignOff = signOff.waiting.filter((r) => r.dueOn !== null && isReminderDay(r.dueOn, today));
  const openMonths = (await monthsOf(client, companyId, today)).filter((m) => m.state !== 'complete' && isReminderDay(m.dueOn, today));
  await tenancyService.openJobPlatformSession(client);
  const found = [requests, calls, toPay, late, returns, lastDays, replies, signOff.outdated, toSignOff, openMonths, chequeDays, memosDue];
  if (found.every((list) => list.length === 0) && lowOn === null) return [];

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

  for (const r of signOff.outdated) drafts.push(...signOffDrafts(people, { ...r, approvalVoid: r.status === 'approved' }, 'outdated', 'outdated'));
  for (const r of toSignOff) drafts.push(...signOffDrafts(people, r, 'due', `due:${today}`));
  if (openMonths.length > 0) {
    const missing = openMonths.map((m) => ({ period: m.period, dueOn: m.dueOn, missing: m.items.filter((i) => !isMonthItemDone(i)).length }));
    drafts.push(...monthDrafts(recipients.holding(own, 'portal.create'), companyId, missing, today, 'daily'));
    if (openMonths.some((m) => m.state === 'late')) {
      for (const p of recipients.preferAssigned(recipients.firmSide(recipients.holding(people, 'portal.approve')))) firms.addLatePapers(p.userId, p.via.scopeId!);
    }
  }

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
  for (const c of chequeDays) {
    const kind = c.received ? 'cheques_to_deposit' : 'cheques_to_clear';
    tell(recipients.workersOn(people, 'banking.view', 'banking.create'), kind, null, { count: c.count, dueOn: c.date }, { to: 'cheques', companyId }, `${kind}:${companyId}:${c.date}`);
  }
  for (const m of memosDue) {
    tell(recipients.workersOn(people, 'accounting.view', 'accounting.create'), 'memo_due', m.id, { ref: m.code, dueOn: m.remindOn }, { to: 'memo', companyId, memoId: m.id }, `memo:${m.id}:${m.remindOn}`);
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
