import {
  REMINDER_HOURLY_LIMIT,
  REMINDER_PLACEHOLDERS,
  sendReminderBody,
  type LocaleCode,
  type ReminderTemplateBody,
  type ReminderTemplateQuery,
  type ReminderTemplateView,
  type ReminderDetail,
  type ReminderListQuery,
  type ReminderPreviewResponse,
  type ReminderView,
  type SendReminderBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { billRowOf, openItemsAsOf } from './reports.outstanding.service.js';
import { requireKeys } from './reports.payment.access.js';
import { partyNames, refOf, requireParty, userRefs } from './reports.payment.parties.js';
import { defaultTemplate, fillTemplate, formatInr, renderReminderBody, unknownPlaceholders } from './reports.reminders.render.js';
import * as repository from './reports.reminders.repository.js';
import * as reportsRepository from './reports.repository.js';
import type { ReportCaller, ReportCtx } from './reports.types.js';
import { afterCommit } from '../../common/after-commit.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { mailQueue, type PaymentReminderMailJobData } from '../../jobs/queues.js';
import { recordOn } from '../audit/audit.service.js';
import { wrapEmail } from '../branding/branding.email-layout.js';
import * as brandingService from '../branding/branding.service.js';
import { getDefaultLocale } from '../settings/settings.service.js';
import { getProfile } from '../tenancy/tenancy.profile.service.js';

/**
 * T-1712 payment reminders. One reminder is one email to one customer, composed by the user (D1): the subject and
 * body are exactly what they typed; the only generated part is the factual open-items table (D2). Nothing is sent
 * automatically. The row is inserted `queued` and the message is queued AFTER commit (D6); the mail worker sends
 * it and marks it `sent` or `failed`. The body, subject and recipients are never logged or audited.
 */

/** D7: every reminder route needs these on top of the declared `sales.share`. */
const SEND_KEYS = ['sales.share', 'reports.view', 'sales.view'] as const;
const READ_KEYS = ['reports.view', 'sales.view'] as const;

const ZERO = new Decimal(0);

const iso = (d: Date): string => d.toISOString();

async function toViews(ctx: ReportCtx, rows: repository.ReminderRow[]): Promise<ReminderView[]> {
  const names = await partyNames(ctx.client, ctx.companyId, rows.map((r) => r.partyId));
  const people = await userRefs(rows.map((r) => r.createdBy));
  return rows.map((r) => ({
    id: r.id,
    partyId: r.partyId,
    partyName: names.get(r.partyId) ?? '',
    to: r.recipients,
    subject: r.subject,
    includeOpenItems: r.includeOpenItems,
    totalDue: r.totalDue,
    status: r.status,
    failureCode: r.failureCode,
    createdBy: refOf(people, r.createdBy),
    createdAt: iso(r.createdAt),
    sentAt: r.sentAt ? iso(r.sentAt) : null,
  }));
}

/** The party's open receivable items as at today (balance above zero: a credit is not a reminder line). */
async function dueItems(ctx: ReportCtx, partyId: string, today: string) {
  const items = await openItemsAsOf(ctx, { side: 'receivable', asOf: today, partyIds: [partyId] });
  return items
    .filter((i) => new Decimal(i.balance).isPositive())
    .map((i) => billRowOf(i, today, 'due_date'))
    .sort((a, b) => (a.dueDate ?? a.date).localeCompare(b.dueDate ?? b.date) || (a.number ?? '').localeCompare(b.number ?? ''));
}

const totalOf = (items: { balance: string }[]): string => items.reduce((t, i) => t.plus(i.balance), ZERO).toFixed(2);

/** Q-RPT-02 A: the company's own text for `locale`, else the built-in default (placeholders still literal). */
async function templateFor(ctx: ReportCtx, locale: LocaleCode): Promise<{ subject: string; body: string; row: repository.TemplateRow | null }> {
  const row = await repository.findTemplate(ctx.client, ctx.companyId, locale);
  return row ? { subject: row.subject, body: row.body, row } : { ...defaultTemplate(locale), row: null };
}

/** `POST /payment-tracking/reminders/preview`. */
export async function preview(ctx: ReportCtx, caller: ReportCaller, tenancy: TenancyContext, partyId: string): Promise<ReminderPreviewResponse> {
  requireKeys(caller, SEND_KEYS);
  const party = await requireParty(ctx.client, ctx.companyId, partyId, 'receivable');
  const today = await reportsRepository.today(ctx.client);
  const items = await dueItems(ctx, partyId, today);
  const last = await repository.lastSentAt(ctx.client, ctx.companyId, partyId);
  const total = totalOf(items);
  const profile = await getProfile(ctx.client, tenancy, ctx.companyId);
  const locale = (await getDefaultLocale(ctx.client, ctx.companyId)) as LocaleCode;
  const template = await templateFor(ctx, locale);
  const vars = { companyName: profile.name, partyName: party.name, amountDue: formatInr(total), invoiceCount: String(items.length) };
  return {
    partyId,
    partyName: party.name,
    to: validRecipient(party.email),
    openItems: items,
    totalDue: total,
    lastSentAt: last ? iso(last) : null,
    suggested: { locale, subject: fillTemplate(template.subject, vars), body: fillTemplate(template.body, vars) },
  };
}

/** `GET /payment-tracking/reminders/template`: the company's text for a language (default: the company's language), or the built-in default. */
export async function getTemplate(ctx: ReportCtx, caller: ReportCaller, q: ReminderTemplateQuery): Promise<ReminderTemplateView> {
  requireKeys(caller, READ_KEYS);
  const locale = q.locale ?? ((await getDefaultLocale(ctx.client, ctx.companyId)) as LocaleCode);
  const t = await templateFor(ctx, locale);
  return { locale, subject: t.subject, body: t.body, isDefault: t.row === null, placeholders: [...REMINDER_PLACEHOLDERS], updatedAt: t.row ? iso(t.row.updatedAt) : null };
}

function assertTemplateText(body: ReminderTemplateBody): void {
  const issues: Record<string, { code: 'INVALID' }[]> = {};
  if (unknownPlaceholders(body.subject).length > 0) issues.subject = [{ code: 'INVALID' }];
  if (unknownPlaceholders(body.body).length > 0) issues.body = [{ code: 'INVALID' }];
  if (Object.keys(issues).length > 0) throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: issues });
}

const templateAudit = (ctx: ReportCtx, locale: string, reset: boolean) =>
  recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.PAYMENT_REMINDER_TEMPLATE_UPDATED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'payment_reminder_template',
      entityId: ctx.companyId,
      // The locale and whether it was reset: never the text.
      summary: { locale, reset },
    },
    ctx.actor,
  );

/** `PUT /payment-tracking/reminders/template`: saves the company's default text for one language. */
export async function putTemplate(ctx: ReportCtx, caller: ReportCaller, body: ReminderTemplateBody): Promise<ReminderTemplateView> {
  requireKeys(caller, ['settings.edit', ...READ_KEYS]);
  assertTemplateText(body);
  const row = await repository.upsertTemplate(ctx.client, ctx.companyId, ctx.actor.userId, body);
  await templateAudit(ctx, body.locale, false);
  return { locale: row.locale, subject: row.subject, body: row.body, isDefault: false, placeholders: [...REMINDER_PLACEHOLDERS], updatedAt: iso(row.updatedAt) };
}

/** `DELETE /payment-tracking/reminders/template?locale=`: back to the built-in default (idempotent). */
export async function resetTemplate(ctx: ReportCtx, caller: ReportCaller, q: ReminderTemplateQuery): Promise<void> {
  requireKeys(caller, ['settings.edit', ...READ_KEYS]);
  const locale = q.locale ?? ((await getDefaultLocale(ctx.client, ctx.companyId)) as LocaleCode);
  if (await repository.deleteTemplate(ctx.client, ctx.companyId, locale)) await templateAudit(ctx, locale, true);
}

/** The party's Masters email as a recipient list, or none when it is not a usable address. */
function validRecipient(email: string | null): string[] {
  if (!email) return [];
  const parsed = sendReminderBody.shape.to.safeParse([email]);
  return parsed.success && parsed.data ? parsed.data : [];
}

/** `POST /payment-tracking/reminders`. */
export async function send(ctx: ReportCtx, caller: ReportCaller, tenancy: TenancyContext, body: SendReminderBody): Promise<ReminderView> {
  requireKeys(caller, SEND_KEYS);
  const party = await requireParty(ctx.client, ctx.companyId, body.partyId, 'receivable');
  const today = await reportsRepository.today(ctx.client);

  // D4: nothing to remind about.
  const items = await dueItems(ctx, body.partyId, today);
  if (items.length === 0) throw new AppError('PAYMENT_REMINDER_NOTHING_DUE');

  // D3: recipients are the user's list, else the party's own email.
  const recipients = body.to ?? validRecipient(party.email);
  if (recipients.length === 0) throw new AppError('PAYMENT_REMINDER_NO_RECIPIENT');

  // D6: the hourly company limit cannot be forced past.
  const usage = await repository.hourlyUsage(ctx.client, ctx.companyId);
  if (usage.count >= REMINDER_HOURLY_LIMIT) {
    const waitMs = usage.oldest ? usage.oldest.getTime() + 3_600_000 - Date.now() : 3_600_000;
    throw new AppError('REQUEST_RATE_LIMITED', { retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) });
  }
  if (!body.force) {
    const last = await repository.latestActiveOn(ctx.client, ctx.companyId, body.partyId, today);
    if (last) throw new AppError('PAYMENT_REMINDER_TOO_SOON', { lastSentAt: iso(last) });
  }

  const total = totalOf(items);
  const row = await repository.insert(ctx.client, {
    companyId: ctx.companyId,
    partyId: body.partyId,
    recipients,
    subject: body.subject,
    body: body.body,
    includeOpenItems: body.includeOpenItems,
    openItemsSnapshot: body.includeOpenItems ? { items, total, asOf: today } : null,
    totalDue: total,
    createdBy: ctx.actor.userId,
  });

  // D2/D3: rendered now, in the company's default language, From display name = the company's name.
  const profile = await getProfile(ctx.client, tenancy, ctx.companyId);
  const locale = await getDefaultLocale(ctx.client, ctx.companyId);
  const rendered = renderReminderBody({ body: body.body, items: body.includeOpenItems ? items : null, total, asOf: today, locale });
  const brand = await brandingService.getDocumentBrand(ctx.client, ctx.companyId);
  const wrapped = wrapEmail({ brand, bodyHtml: rendered.html, bodyText: rendered.text, locale, showLogo: false });
  const job: PaymentReminderMailJobData = {
    kind: 'payment_reminder',
    companyId: ctx.companyId,
    reminderId: row.id,
    message: {
      to: recipients.join(', '),
      subject: body.subject,
      text: wrapped.text,
      html: wrapped.html,
      fromName: profile.name,
      ...(profile.email ? { replyTo: profile.email } : {}),
    },
  };
  afterCommit(ctx.client, async () => {
    await mailQueue.add('payment_reminder', job, { jobId: `payment-reminder-${row.id}` });
  });

  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.PAYMENT_REMINDER_QUEUED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'payment_reminder',
      entityId: row.id,
      // Counts and amounts only: never the recipients, subject or body.
      summary: { partyId: body.partyId, recipientCount: recipients.length, includeOpenItems: body.includeOpenItems, totalDue: total, forced: body.force },
    },
    ctx.actor,
  );
  const [view] = await toViews(ctx, [row]);
  return view!;
}

/** `GET /payment-tracking/reminders`. */
export async function list(ctx: ReportCtx, caller: ReportCaller, q: ReminderListQuery) {
  requireKeys(caller, READ_KEYS);
  const { rows, total } = await repository.list(ctx.client, ctx.companyId, q, q.page, q.pageSize);
  return { data: await toViews(ctx, rows), page: q.page, pageSize: q.pageSize, total, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) };
}

/** `GET /payment-tracking/reminders/:id`: the only place the typed body and the snapshot are returned. */
export async function get(ctx: ReportCtx, caller: ReportCaller, id: string): Promise<ReminderDetail> {
  requireKeys(caller, READ_KEYS);
  const row = await repository.findById(ctx.client, ctx.companyId, id);
  if (!row) throw new AppError('PAYMENT_REMINDER_NOT_FOUND');
  const [view] = await toViews(ctx, [row]);
  return { ...view!, body: row.body, openItemsSnapshot: row.openItemsSnapshot };
}
