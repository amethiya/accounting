import type { PoolClient } from 'pg';

import { todayIst } from './notifications.dates.js';
import * as recipients from './notifications.recipients.js';
import type { AlertDraft } from './notifications.types.js';
import * as requestsService from '../client-requests/client-requests.service.js';
import type { ClientRequestDomainEvent } from '../client-requests/client-requests.types.js';
import type { PortalEvent } from '../customer-portal/customer-portal.events.js';
import * as months from '../customer-portal/customer-portal.months.service.js';
import * as reviewService from '../review/review.service.js';
import type { ReviewDomainEvent, ReviewItemRow } from '../review/review.types.js';
import type { SignOffEvent } from '../sign-offs/sign-offs.events.js';
import * as signOffs from '../sign-offs/sign-offs.service.js';
import type { SignOffRow } from '../sign-offs/sign-offs.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';
import type { CompanyPerson } from '../tenancy/tenancy.service.js';

/**
 * T-2601 - turns something that happened into alerts. Runs in the background job under a PLATFORM session; it only reads
 * and returns drafts. The row is read again here, so an event whose document has since moved on tells nobody off-hand.
 */

const paramsOf = (item: ReviewItemRow) => ({ documentType: item.documentType, number: item.documentNumber, party: item.counterpartyName });

function reviewerDraft(item: ReviewItemRow, person: CompanyPerson) {
  return {
    userId: person.userId,
    companyId: item.companyId,
    caFirmId: person.via.scopeType === 'ca_firm' ? person.via.scopeId : null,
    entityId: item.id,
    params: paramsOf(item),
    link:
      person.via.scopeType === 'ca_firm'
        ? ({ to: 'practiceReview', firmId: person.via.scopeId, companyId: item.companyId, itemId: item.id } as const)
        : ({ to: 'approval', companyId: item.companyId, itemId: item.id } as const),
  };
}

function authorDraft(item: ReviewItemRow, person: CompanyPerson) {
  return {
    userId: person.userId,
    companyId: item.companyId,
    caFirmId: null,
    entityId: item.id,
    params: paramsOf(item),
    link: { to: 'document', companyId: item.companyId, documentType: item.documentType, documentId: item.documentId } as const,
  };
}

export async function reviewAlerts(client: PoolClient, event: ReviewDomainEvent): Promise<AlertDraft[]> {
  if (!['submitted', 'level_approved', 'returned', 'approved', 'reviewer_edited', 'commented'].includes(event.kind)) return [];
  const item = await reviewService.findItemForAlert(client, event.companyId, event.itemId);
  if (!item) return [];
  const people = await tenancyService.listCompanyPeople(client, event.companyId);
  const notActor = (p: CompanyPerson): boolean => p.userId !== event.actorId;
  /** The person whose document it is: who sent it in, else who made it. */
  const author = people.filter((p) => p.userId === (event.submittedBy ?? event.createdBy)).filter(notActor);
  const key = (what: string): string => `review:${what}:${item.id}:${event.at}`;

  switch (event.kind) {
    case 'submitted':
    case 'level_approved': {
      if (item.state !== 'submitted') return []; // approved, withdrawn or posted straight away: nothing waits
      const managing = item.route === 'practice' ? await tenancyService.getManagingEngagement(client, item.companyId) : null;
      const firmId = managing && managing.caFirmId === item.caFirmId ? managing.caFirmId : null;
      const reviewers = (among: CompanyPerson[]) => recipients.reviewersOf(among, item.module, [item.submittedBy, item.createdBy], firmId).filter(notActor);
      // M20: with approval levels only the level now waiting is told; an owner standing in only when nobody holds its role.
      const level = await reviewService.levelApprovers(client, item, managing, people);
      const holders = level ? reviewers(people.filter((p) => level.holders.has(p.userId))) : reviewers(people);
      const told = level && holders.length === 0 ? reviewers(people.filter((p) => level.standIns.has(p.userId))) : holders;
      // One key per level, so a late job never tells the same people twice about the same level.
      const dedupeKey = level ? `review:level:${item.id}:${item.submissionCount}:${item.approvalsDone}` : key('submitted');
      return told.map((p) => ({ ...reviewerDraft(item, p), kind: 'review_submitted', dedupeKey }));
    }
    case 'returned':
      return author.map((p) => ({ ...authorDraft(item, p), kind: 'review_returned', dedupeKey: key('returned') }));
    case 'approved':
      return author.map((p) => ({ ...authorDraft(item, p), kind: 'review_approved', dedupeKey: key('approved') }));
    case 'reviewer_edited':
      return author.map((p) => ({ ...authorDraft(item, p), kind: 'review_edited', dedupeKey: `review:edited:${item.id}:${item.submissionCount}` }));
    case 'commented': {
      const reviewers = people.filter((p) => p.userId === item.reviewStartedBy || p.userId === item.decidedBy).filter(notActor);
      // An internal note stays inside the firm (Q-REV-06 A).
      const internal = event.visibility !== 'shared';
      const toReviewers = internal ? recipients.firmSide(reviewers) : reviewers;
      const toAuthor = internal ? [] : author.filter((p) => !toReviewers.includes(p));
      const common = { kind: 'review_commented' as const, dedupeKey: key('commented'), collapse: true };
      return [...toReviewers.map((p) => ({ ...reviewerDraft(item, p), ...common })), ...toAuthor.map((p) => ({ ...authorDraft(item, p), ...common }))];
    }
    default:
      return [];
  }
}

type RequestRow = NonNullable<Awaited<ReturnType<typeof requestsService.findRequestForAlert>>>;

export function requestDraft(row: RequestRow, p: CompanyPerson): Pick<AlertDraft, 'userId' | 'companyId' | 'caFirmId' | 'entityId' | 'params' | 'link'> {
  const firmId = p.via.scopeType === 'ca_firm' ? p.via.scopeId : null;
  return {
    userId: p.userId,
    companyId: row.companyId,
    caFirmId: firmId,
    entityId: row.id,
    params: { ref: requestsService.refOf(row), title: row.title, ...(row.dueOn ? { dueOn: row.dueOn } : {}) },
    link: firmId ? { to: 'practiceRequest', firmId, companyId: row.companyId, requestId: row.id } : { to: 'request', companyId: row.companyId, requestId: row.id },
  };
}

const REQUEST_KIND = {
  raised: 'request_raised',
  replied: 'request_replied',
  resolved: 'request_resolved',
  cancelled: 'request_cancelled',
  reopened: 'request_reopened',
} as const;

/** The side that did not act is told. */
export async function requestAlerts(client: PoolClient, event: ClientRequestDomainEvent, at: string): Promise<AlertDraft[]> {
  const row = await requestsService.findRequestForAlert(client, event.companyId, event.requestId);
  if (!row) return [];
  const people = await tenancyService.listCompanyPeople(client, event.companyId);
  return recipients
    .requestAudience(people, requestsService.other(event.side), row.caFirmId, (p) => requestsService.mayBeAlerted(p.keys, row))
    .map((p) => ({
      ...requestDraft(row, p),
      kind: REQUEST_KIND[event.kind],
      dedupeKey: `request:${event.kind}:${row.id}:${at}`,
      ...(event.kind === 'replied' ? { collapse: true } : {}),
    }));
}

/** Papers in the customer portal: new ones for the accountants who work through them, ones to send again for the customer. */
export async function paperAlerts(client: PoolClient, event: PortalEvent, at: string): Promise<AlertDraft[]> {
  const people = (await tenancyService.listCompanyPeople(client, event.companyId)).filter((p) => p.userId !== event.actorId);
  const accountants = recipients.preferAssigned(recipients.firmSide(recipients.holding(people, 'portal.approve')));
  const senders = recipients.clientSide(recipients.holding(people, 'portal.create'));
  const base = (p: CompanyPerson) => ({ userId: p.userId, companyId: event.companyId, caFirmId: p.via.scopeType === 'ca_firm' ? p.via.scopeId : null, entityId: event.companyId });
  const toMonths = { to: 'months' as const, companyId: event.companyId };

  if (event.kind === 'month_again') {
    return senders.map((p) => ({
      ...base(p),
      kind: 'months_again',
      params: { period: event.period, ...(event.paperKind ? { paperKind: event.paperKind } : {}) },
      link: toMonths,
      dedupeKey: `months:again:${event.companyId}:${event.period}:${event.paperKind ?? ''}:${at}`,
    }));
  }
  if (event.kind === 'month_reminder') return monthDrafts(senders, event.companyId, [{ period: event.period, dueOn: await monthDue(client, event.companyId, event.period, at), missing: event.count }], todayIst(new Date(at)), 'asked');
  if (event.kind === 'papers_resend') {
    return senders.map((p) => ({ ...base(p), kind: 'papers_resend', params: { count: event.count }, link: { to: 'papers', companyId: event.companyId }, dedupeKey: `papers:papers_resend:${event.companyId}:${at}` }));
  }

  const told = accountants.map((p) => ({ ...base(p), firmId: p.via.scopeId! }));
  const drafts: AlertDraft[] = [];
  if (event.kind === 'papers_sent') {
    // Twenty photos sent in four goes are one thing to look at.
    for (const { firmId, ...p } of told) {
      drafts.push({ ...p, kind: 'papers_sent', params: { count: event.count }, link: { to: 'practicePapers', firmId, companyId: event.companyId }, dedupeKey: `papers:papers_sent:${event.companyId}:${at}`, collapse: true });
    }
  }
  // Either one can be the last thing a month was waiting for.
  const month = (await months.monthsOf(client, event.companyId, todayIst(new Date(at)))).find((m) => m.period === event.period);
  if (month?.state === 'complete') {
    // Asked again and finished again is new; one more photo in a finished month is not.
    const finished = month.items.reduce((last, i) => (i.markedAt && i.markedAt > last ? i.markedAt : last), '');
    for (const { firmId, ...p } of told) {
      drafts.push({ ...p, kind: 'months_complete', params: { period: event.period }, link: { to: 'practiceMonths', firmId, companyId: event.companyId }, dedupeKey: `months:complete:${event.companyId}:${event.period}:${finished}` });
    }
  }
  return drafts;
}

async function monthDue(client: PoolClient, companyId: string, period: string, at: string): Promise<string> {
  return (await months.monthsOf(client, companyId, todayIst(new Date(at)))).find((m) => m.period === period)?.dueOn ?? todayIst(new Date(at));
}

/** One reminder per person and day, whatever the number of months: the oldest month is named and the rest counted. */
export function monthDrafts(people: CompanyPerson[], companyId: string, open: { period: string; dueOn: string; missing: number }[], today: string, how: 'daily' | 'asked'): AlertDraft[] {
  const oldest = open.reduce((a, b) => (b.dueOn < a.dueOn ? b : a));
  return people.map((p) => ({
    userId: p.userId,
    companyId,
    caFirmId: null,
    kind: oldest.dueOn < today ? 'months_late' : 'months_due',
    entityId: companyId,
    params: { period: oldest.period, dueOn: oldest.dueOn, count: open.reduce((n, m) => n + m.missing, 0) },
    link: { to: 'months', companyId },
    dedupeKey: `months:${how}:${companyId}:${today}`,
  }));
}

const SIGN_OFF_KIND = { asked: 'sign_off_asked', approved: 'sign_off_approved', changes_asked: 'sign_off_changes', outdated: 'sign_off_outdated' } as const;

const signOffPeriod = (r: SignOffRow): string => (r.kind === 'year_accounts' ? (r.dateFrom.slice(0, 4) === r.dateTo.slice(0, 4) ? r.dateFrom.slice(0, 4) : `${r.dateFrom.slice(0, 4)}-${r.dateTo.slice(2, 4)}`) : r.period);
export const signOffParams = (r: SignOffRow) => ({ period: signOffPeriod(r), ...(r.kind === 'year_accounts' ? {} : { returnType: r.kind }), ...(r.dueOn ? { dueOn: r.dueOn } : {}) });

/** Asked: the customer is told. Answered: the accountant. When the figures changed, the accountant, and the customer if they had approved. */
export function signOffDrafts(people: CompanyPerson[], row: SignOffRow, what: keyof typeof SIGN_OFF_KIND | 'due', key: string): AlertDraft[] {
  const own = recipients.clientSide(recipients.holding(people, 'portal.edit'));
  const firm = recipients.preferAssigned(recipients.firmSide(recipients.holding(people, 'portal.approve'), row.caFirmId));
  const told = what === 'asked' || what === 'due' ? own : what === 'outdated' && row.approvalVoid ? [...firm, ...own] : firm;
  return told.map((p) => {
    const firmId = p.via.scopeType === 'ca_firm' ? p.via.scopeId : null;
    return {
      userId: p.userId,
      companyId: row.companyId,
      caFirmId: firmId,
      kind: what === 'due' ? 'sign_off_due' : SIGN_OFF_KIND[what],
      entityId: row.id,
      params: signOffParams(row),
      link: firmId ? { to: 'practiceSignOff', firmId, companyId: row.companyId, signOffId: row.id } : { to: 'signOff', companyId: row.companyId, signOffId: row.id },
      dedupeKey: `sign_off:${row.id}:${key}`,
    };
  });
}

export async function signOffAlerts(client: PoolClient, event: SignOffEvent): Promise<AlertDraft[]> {
  const row = await signOffs.findForAlert(client, event.companyId, event.signOffId);
  if (!row) return [];
  const drafts = signOffDrafts(await tenancyService.listCompanyPeople(client, event.companyId), row, event.kind, event.kind);
  return event.kind === 'asked' && row.status !== 'waiting' ? [] : drafts;
}
