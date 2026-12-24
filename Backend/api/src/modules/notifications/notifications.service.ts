import {
  canReceiveEmail,
  NOTIFICATION_DEFAULTS,
  NOTIFICATION_KIND_TOPIC,
  NOTIFICATION_TOPICS,
  notificationKind,
  type NotificationListQuery,
  type NotificationListResponse,
  type NotificationPreferencesView,
  type NotificationView,
  type PhoneBody,
  type UpdateNotificationPreferencesBody,
} from '@books/shared';
import type { Pool, PoolClient } from 'pg';

import { todayIst } from './notifications.dates.js';
import { companyDueAlerts, FirmTally, listCompanyIds } from './notifications.due.js';
import { paperAlerts, requestAlerts, reviewAlerts, signOffAlerts } from './notifications.events.js';
import { alertSentence, renderAlertMail } from './notifications.mail.js';
import * as repo from './notifications.repository.js';
import type { AlertDraft, AlertJobData, AlertRow } from './notifications.types.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { translatorFor } from '../../i18n/index.js';
import type { MailMessage } from '../../lib/mailer.js';
import { pushIsOn, type PushMessage } from '../../lib/phone-push.js';
import { getScopeBrand } from '../branding/branding.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-2601 - alerts (M16). Two halves: the signed-in user's own list and choices (self-service, their session), and the
 * background half that creates alerts and their email copies (platform session, no caller).
 */

const KEEP_DAYS = 180;

// ------------------------------------------------------------------- the user's own list

export interface NotificationCtx {
  client: PoolClient;
  userId: string;
  sessionId: string;
  tenancy: TenancyContext;
}

/** Alerts about a company the user can no longer open are not shown, nor counted. */
async function reachOf(ctx: NotificationCtx, unreadOnly: boolean): Promise<repo.Reach> {
  const scopes = await repo.scopesOf(ctx.client, ctx.userId, unreadOnly);
  return tenancyService.filterReachable(ctx.client, ctx.userId, scopes, tenancyService.restoreVarsOf(ctx.userId, ctx.tenancy));
}

async function viewsOf(ctx: NotificationCtx, rows: AlertRow[]): Promise<NotificationView[]> {
  const ids = [...new Set(rows.flatMap((r) => (r.companyId ? [r.companyId] : [])))];
  // Company names are tenant rows; every id here has just been checked against the user's own access.
  const names = await tenancyService.withTemporaryScope(
    ctx.client,
    ctx.userId,
    ctx.tenancy,
    { scopeType: 'platform', companyId: null, partnerId: null },
    () => tenancyService.getCompanyNames(ctx.client, ids),
  );
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    company: r.companyId ? { id: r.companyId, name: names.get(r.companyId) ?? '' } : null,
    params: r.params,
    link: r.link,
    createdAt: r.createdAt,
    readAt: r.readAt,
  }));
}

export async function list(ctx: NotificationCtx, q: NotificationListQuery): Promise<NotificationListResponse> {
  const { rows, total } = await repo.list(ctx.client, ctx.userId, await reachOf(ctx, q.unread), q.unread, q.page, q.pageSize);
  // A kind this build does not know (written by a newer one) cannot be worded: leave it out rather than fail the list.
  const known = rows.filter((r) => notificationKind.safeParse(r.kind).success);
  return { data: await viewsOf(ctx, known), page: q.page, pageSize: q.pageSize, total, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) };
}

export async function unreadCount(ctx: NotificationCtx): Promise<{ unread: number }> {
  return { unread: await repo.countUnread(ctx.client, ctx.userId, await reachOf(ctx, true)) };
}

/** Marks one alert read and returns it (the email link needs to know where it opens). */
export async function read(ctx: NotificationCtx, id: string): Promise<NotificationView> {
  const row = await repo.findVisible(ctx.client, ctx.userId, id);
  if (!row) throw new AppError('NOTIFICATION_NOT_FOUND');
  const reach = await tenancyService.filterReachable(
    ctx.client,
    ctx.userId,
    { companyIds: row.companyId ? [row.companyId] : [], firmIds: row.caFirmId ? [row.caFirmId] : [] },
    tenancyService.restoreVarsOf(ctx.userId, ctx.tenancy),
  );
  if ((row.companyId && reach.companyIds.length === 0) || (row.caFirmId && reach.firmIds.length === 0)) throw new AppError('NOTIFICATION_NOT_FOUND');
  await repo.markRead(ctx.client, ctx.userId, id);
  return (await viewsOf(ctx, [{ ...row, readAt: row.readAt ?? new Date().toISOString() }]))[0]!;
}

export async function readAll(ctx: NotificationCtx): Promise<void> {
  await repo.markRead(ctx.client, ctx.userId, null);
}

export async function preferences(ctx: NotificationCtx): Promise<NotificationPreferencesView> {
  const mine = (await repo.preferencesOf(ctx.client, [ctx.userId])).get(ctx.userId);
  return { preferences: NOTIFICATION_TOPICS.map((topic) => ({ topic, ...(mine?.get(topic) ?? NOTIFICATION_DEFAULTS[topic]) })) };
}

export async function updatePreferences(ctx: NotificationCtx, body: UpdateNotificationPreferencesBody): Promise<NotificationPreferencesView> {
  for (const p of body.preferences) await repo.savePreference(ctx.client, ctx.userId, p.topic, { inApp: p.inApp, email: p.email });
  return preferences(ctx);
}

// ------------------------------------------------------------------- the phone this session is on

/** T-6102: from now on this signed-in phone gets the person's alerts. It ends with the session. */
export async function savePhone(ctx: NotificationCtx, body: PhoneBody): Promise<void> {
  await tenancyService.withTemporaryScope(ctx.client, ctx.userId, ctx.tenancy, { scopeType: 'platform', companyId: null, partnerId: null }, () =>
    repo.savePhone(ctx.client, ctx.userId, ctx.sessionId, body),
  );
}

export async function removePhone(ctx: NotificationCtx): Promise<void> {
  await repo.removePhone(ctx.client, ctx.sessionId);
}

// ------------------------------------------------------------------- creating alerts (background)

async function inPlatformTx<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await tenancyService.openJobPlatformSession(client);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

/** Applies each person's choices and stores what is left. Needs a platform session. Returns how many were new. */
export async function store(client: PoolClient, drafts: AlertDraft[]): Promise<number> {
  if (drafts.length === 0) return 0;
  const chosen = await repo.preferencesOf(client, [...new Set(drafts.map((d) => d.userId))]);
  let stored = 0;
  for (const d of drafts) {
    const topic = NOTIFICATION_KIND_TOPIC[d.kind];
    const channels = chosen.get(d.userId)?.get(topic) ?? NOTIFICATION_DEFAULTS[topic];
    if (!channels.inApp && !channels.email) continue;
    // The phone shows what the app shows: one choice for both.
    if (await repo.insert(client, d, channels, channels.inApp && pushIsOn())) stored += 1;
  }
  return stored;
}

function eventAlerts(client: PoolClient, data: Exclude<AlertJobData, { kind: 'due_scan' }>): Promise<AlertDraft[]> {
  switch (data.kind) {
    case 'review':
      return reviewAlerts(client, data.event);
    case 'papers':
      return paperAlerts(client, data.event, data.at);
    case 'sign_off':
      return signOffAlerts(client, data.event);
    case 'request':
      return requestAlerts(client, data.event, data.at);
  }
}

/** One background job. Safe to repeat: every alert has a key, so a retry adds nothing twice. */
export async function runJob(pool: Pool, data: AlertJobData, now: Date = new Date()): Promise<{ stored: number; failed: number }> {
  if (data.kind !== 'due_scan') {
    const stored = await inPlatformTx(pool, async (client) =>
      store(client, await eventAlerts(client, data)),
    );
    return { stored, failed: 0 };
  }

  const today = todayIst(now);
  const firms = new FirmTally();
  let stored = 0;
  let failed = 0;
  for (const companyId of await listCompanyIds(pool)) {
    try {
      stored += await inPlatformTx(pool, async (client) => store(client, await companyDueAlerts(client, companyId, today, firms)));
    } catch (err) {
      failed += 1;
      console.error(`notifications: due check for company ${companyId} failed: ${err instanceof Error ? err.name : 'error'}`);
    }
  }
  stored += await inPlatformTx(pool, async (client) => {
    await repo.purgeOlderThan(client, KEEP_DAYS);
    return store(client, firms.drafts(today));
  });
  return { stored, failed };
}

// ------------------------------------------------------------------- email copies (background)

/** Every alert still waiting for its email, one group per person: a morning's due dates arrive as one message. */
export async function pendingEmails(pool: Pool): Promise<string[][]> {
  const rows = await inPlatformTx(pool, (client) => repo.listQueuedEmailIds(client));
  const byUser = new Map<string, string[]>();
  for (const r of rows) byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), r.id]);
  return [...byUser.values()];
}

/**
 * Sends one email for these alerts (all one person's). Only rows still `queued` are sent and they stay locked until the
 * mail is handed over, so two jobs never send the same alert. Access is checked again: someone removed meanwhile gets nothing.
 */
export async function deliverEmail(pool: Pool, ids: string[], send: (message: MailMessage) => Promise<unknown>): Promise<void> {
  await inPlatformTx(pool, async (client) => {
    const rows = await repo.lockQueuedEmails(client, ids);
    const first = rows[0];
    if (!first) return;
    const to = await repo.findAddressee(client, first.userId);
    const reach = await tenancyService.filterReachable(
      client,
      first.userId,
      { companyIds: rows.flatMap((r) => r.companyId ?? []), firmIds: rows.flatMap((r) => r.caFirmId ?? []) },
      { userId: null, scopeType: 'platform', companyId: null, partnerId: null, caFirmId: null },
    );
    // Someone who signs in with a mobile number has no mailbox; their alerts stay in the app.
    const open = to?.active && canReceiveEmail(to.email)
      ? rows.filter((r) => r.userId === first.userId && (!r.companyId || reach.companyIds.includes(r.companyId)) && (!r.caFirmId || reach.firmIds.includes(r.caFirmId)))
      : [];
    if (to && open.length > 0) {
      const names = await tenancyService.getCompanyNames(client, [...new Set(open.flatMap((r) => r.companyId ?? []))]);
      const lead = open[0]!;
      const brand = lead.companyId ? await getScopeBrand(client, 'company', lead.companyId) : await getScopeBrand(client, 'ca_firm', lead.caFirmId);
      await send(
        renderAlertMail({
          to: to.email,
          fullName: to.fullName,
          locale: to.locale,
          brand,
          alerts: open.map((row) => ({ row, companyName: row.companyId ? (names.get(row.companyId) ?? null) : null })),
        }),
      );
      await repo.setEmailStatus(client, open.map((r) => r.id), 'sent');
    }
    await repo.setEmailStatus(client, rows.map((r) => r.id), 'skipped'); // whatever was not sent just now
  });
}

/** After the queue's last attempt. */
export async function markEmailFailed(pool: Pool, ids: string[]): Promise<void> {
  await inPlatformTx(pool, (client) => repo.setEmailStatus(client, ids, 'failed'));
}

// ------------------------------------------------------------------- phone copies (background)

/** More than this many at once (the morning check) become one line, so a phone never buzzes ten times in a row. */
const PUSHES_AT_ONCE = 3;

/**
 * T-6102: sends every alert still waiting for its phone copy. As with email, rows stay locked until they are handed over,
 * and access is checked again just before.
 */
export async function deliverPushes(pool: Pool, send: (messages: PushMessage[]) => Promise<{ gone: string[] }>): Promise<void> {
  for (const userId of await inPlatformTx(pool, (client) => repo.usersWithQueuedPushes(client))) {
    await inPlatformTx(pool, async (client) => {
      const rows = await repo.lockQueuedPushes(client, userId);
      if (rows.length === 0) return;
      const phones = await repo.phonesOf(client, userId);
      const reach = await tenancyService.filterReachable(
        client,
        userId,
        { companyIds: rows.flatMap((r) => r.companyId ?? []), firmIds: rows.flatMap((r) => r.caFirmId ?? []) },
        { userId: null, scopeType: 'platform', companyId: null, partnerId: null, caFirmId: null },
      );
      const open = rows.filter((r) => r.readAt === null && (!r.companyId || reach.companyIds.includes(r.companyId)) && (!r.caFirmId || reach.firmIds.includes(r.caFirmId)));
      if (phones.length > 0 && open.length > 0) {
        const names = await tenancyService.getCompanyNames(client, [...new Set(open.flatMap((r) => r.companyId ?? []))]);
        const lead = open[0]!;
        const brand = lead.companyId ? await getScopeBrand(client, 'company', lead.companyId) : await getScopeBrand(client, 'ca_firm', lead.caFirmId);
        const { gone } = await send(
          phones.flatMap(({ token, locale }): PushMessage[] =>
            open.length > PUSHES_AT_ONCE
              ? [{ to: token, title: brand.name, body: translatorFor(locale).t('notification.digestSubject', { count: open.length }), data: { alertId: null } }]
              : open.map((r) => ({ to: token, title: (r.companyId && names.get(r.companyId)) || brand.name, body: alertSentence(r, locale), data: { alertId: r.id } })),
          ),
        );
        if (gone.length > 0) await repo.removePhones(client, gone);
        await repo.setPushStatus(client, open.map((r) => r.id), 'sent');
      }
      await repo.setPushStatus(client, rows.map((r) => r.id), 'skipped'); // whatever was not sent just now
    });
  }
}
