import { emailToLoginId, loginIdToEmail, mobileOf, periodLabel, type PortalUploadKind, type PortalWhatsAppView } from '@books/shared';
import type { Pool, PoolClient } from 'pg';

import { isFromWhatsApp, openMedia, sendText, whatsappConfig, type WhatsAppConfig } from './whatsapp.client.js';
import { messagesIn } from './whatsapp.inbox.js';
import * as repo from './whatsapp.repository.js';
import { KIND_ANSWERS, likelyPeriod, readWords } from './whatsapp.words.js';
import { takeAfterCommit, trackRequestClient } from '../../common/after-commit.js';
import { AppError } from '../../common/errors.js';
import { translatorFor } from '../../i18n/index.js';
import { buildCtx } from '../client-requests/client-requests.service.js';
import * as uploads from '../customer-portal/customer-portal.uploads.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * Bills by WhatsApp. A customer sends a photo or a PDF to the firm's number and it lands in the same inbox as a paper sent
 * in the app, through the same checks. The sender is known by the mobile number they sign in with; a message from any
 * other number reaches no company and nothing of it is kept.
 */
const todayIst = (): string => new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
const config = (): WhatsAppConfig => {
  const c = whatsappConfig();
  if (!c) throw new Error('WhatsApp is not connected.');
  return c;
};

/** One transaction. What it announces (alerts) goes out only after COMMIT. */
async function inTx<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  trackRequestClient(client);
  try {
    await client.query('BEGIN');
    await tenancyService.openJobPlatformSession(client);
    const result = await work(client);
    await client.query('COMMIT');
    for (const action of takeAfterCommit(client)) await action();
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    takeAfterCommit(client);
    client.release();
  }
}

// ------------------------------------------------------------------ receiving

/** Stores what arrived and gives back the ids to work on. Quick, because WhatsApp expects an answer within seconds. */
export async function receive(pool: Pool, raw: string, signature: string | undefined): Promise<string[]> {
  const cfg = whatsappConfig();
  if (!cfg || !isFromWhatsApp(cfg, raw, signature)) throw new AppError('WHATSAPP_SIGNATURE_INVALID');
  const messages = messagesIn(raw, cfg.phoneNumberId);
  if (messages.length === 0) return [];
  return inTx(pool, async (client) => {
    const ids: string[] = [];
    for (const m of messages) {
      const id = await repo.insert(client, m);
      if (id) ids.push(id);
    }
    return ids;
  });
}

/** Messages a stopped server left behind. */
export const pending = (pool: Pool): Promise<string[]> => inTx(pool, (client) => repo.listReceived(client));

// ------------------------------------------------------------------ who sent it

interface SenderCompany {
  id: string;
  name: string;
}
/** The companies this person may send papers for, always in the same order, so "2" means the same one next time. */
async function companiesOf(client: PoolClient, userId: string): Promise<SenderCompany[]> {
  const ids = (await rbacService.listAssignmentsOf(client, userId)).flatMap((a) => (a.scopeType === 'company' && a.scopeId ? [a.scopeId] : []));
  const allowed: string[] = [];
  const active = new Set(await tenancyService.listActiveCompanyIds(client));
  for (const id of new Set(ids)) {
    if (!active.has(id)) continue;
    const people = await tenancyService.listCompanyPeople(client, id);
    if (people.some((p) => p.userId === userId && p.via.scopeType === 'company' && p.keys.has('portal.create'))) allowed.push(id);
  }
  const names = await tenancyService.getCompanyNames(client, allowed);
  return allowed.map((id) => ({ id, name: names.get(id) ?? '' })).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

const COMPANY_KEPT_HOURS = 12;

type T = ReturnType<typeof translatorFor>['t'];
const say = (locale: string | null) => {
  const tr = translatorFor(locale);
  return { t: tr.t as T, locale: tr.locale };
};
const which = (t: T, companies: SenderCompany[]): string => [t('whatsapp.whichCompany' as never), ...companies.map((c, i) => `${i + 1}. ${c.name}`)].join('\n');
const kindName = (t: T, kind: string): string => t(`whatsapp.kind.${kind}` as never);

// ------------------------------------------------------------------ one message

export type Outcome =
  /** Nothing to do, or somebody else already did it. */
  | { then: 'nothing' }
  /** Say this now. */
  | { then: 'say'; to: string; text: string }
  /** The number belongs to no customer. */
  | { then: 'stranger'; to: string }
  /** Files were dealt with: answer once the run is over. `again` = messages to work on first. */
  | { then: 'answer'; userId: string; again: string[] };

async function sessionOf(client: PoolClient, userId: string, companyId: string) {
  const tenancy = await tenancyService.openJobCompanySession(client, userId, companyId);
  return tenancy.via ? buildCtx({ client, companyId, userId, tenancy }) : null;
}

interface Known {
  message: repo.MessageRow;
  sender: repo.Sender;
  companies: SenderCompany[];
  /** Null when the sender has several companies and has not said which. */
  company: SenderCompany | null;
}
const addressOf = (sender: repo.Sender): string => `91${emailToLoginId(sender.email)}`;

export async function handleMessage(pool: Pool, id: string): Promise<Outcome> {
  const start = await inTx(pool, async (client): Promise<Outcome | Known> => {
    const message = await repo.findReceived(client, id);
    if (!message) return { then: 'nothing' };
    const mobile = message.from ? mobileOf(message.from) : null;
    const sender = message.userId
      ? await repo.findSender(client, { userId: message.userId })
      : mobile
        ? await repo.findSender(client, { email: loginIdToEmail(mobile) })
        : null;
    const companies = sender ? await companiesOf(client, sender.userId) : [];
    if (!sender || companies.length === 0) {
      await repo.finish(client, id, { state: 'ignored' });
      return message.from ? { then: 'stranger', to: message.from } : { then: 'nothing' };
    }
    const current = companies.length === 1 ? companies[0]!.id : await repo.currentCompany(client, sender.userId, COMPANY_KEPT_HOURS);
    return { message, sender, companies, company: companies.find((c) => c.id === current) ?? null };
  });
  if ('then' in start) return start;
  if (start.message.type === 'file') return saveFile(pool, start);
  return start.message.type === 'text' ? readText(pool, start) : cannotRead(pool, start);
}

async function finishAs(pool: Pool, { message, sender }: Known, state: repo.MessageState): Promise<Outcome> {
  await inTx(pool, (client) => repo.finish(client, message.id, { state, userId: sender.userId }));
  return { then: 'answer', userId: sender.userId, again: [] };
}
/** A voice note, a video, a place: told to send a photo or a PDF. */
const cannotRead = (pool: Pool, known: Known): Promise<Outcome> => finishAs(pool, known, 'refused');

async function saveFile(pool: Pool, known: Known): Promise<Outcome> {
  const { message, sender, company } = known;
  if (!company) return finishAs(pool, known, 'asked');
  const today = todayIst();
  const words = readWords(message.body ?? '', today);
  const fields = { kind: words.kind ?? ('other' as const), period: words.period ?? likelyPeriod(today), ...(message.body ? { note: message.body.slice(0, 500) } : {}) };
  const media = await openMedia(config(), message.mediaId!);

  const unused: string[] = [];
  try {
    const saved = await inTx(pool, async (client) => {
      const ctx = await sessionOf(client, sender.userId, company.id);
      if (!ctx) throw new Error('The sender lost access while the file was on its way.');
      const stored = await uploads.storeFile(ctx, {
        filename: message.fileName ?? `WhatsApp ${today} ${message.id.slice(0, 4)}`,
        mimetype: media.mimeType,
        stream: media.stream,
        isTruncated: () => false,
      });
      unused.push(stored.storageKey);
      if (!message.fileName) stored.fileName += `.${stored.contentType === 'image/jpeg' ? 'jpg' : stored.contentType.split('/')[1]}`; // photos come without a name
      const { response } = await uploads.commitUpload(ctx, fields, [stored], 'whatsapp');
      const uploadId = response.files[0]?.id;
      await tenancyService.openJobPlatformSession(client);
      const mine = await repo.finish(client, message.id, { state: uploadId ? 'saved' : 'duplicate', userId: sender.userId, companyId: company.id, ...(uploadId ? { uploadId } : {}) });
      if (!mine) throw new Error('This message was already dealt with.');
      return uploadId !== undefined;
    });
    if (saved) unused.length = 0;
  } catch (error) {
    if (!(error instanceof AppError)) throw error; // tried again by the queue
    return finishAs(pool, known, 'refused');
  } finally {
    media.stream.destroy();
    await uploads.removeStored(unused, (m) => console.warn(m));
  }
  return { then: 'answer', userId: sender.userId, again: [] };
}

/** Longer than this is a message to a person, not an answer to us. */
const SHORT_ANSWER_WORDS = 6;

async function readText(pool: Pool, { message, sender, companies, company }: Known): Promise<Outcome> {
  const { t, locale } = say(sender.locale);
  const to = addressOf(sender);
  const body = message.body ?? '';
  const words = readWords(body.split(/\s+/).length <= SHORT_ANSWER_WORDS ? body : '', todayIst());

  return inTx(pool, async (client): Promise<Outcome> => {
    const finish = (state: 'done' | 'asked' | 'ignored', companyId?: string) => repo.finish(client, message.id, { state, userId: sender.userId, ...(companyId ? { companyId } : {}) });

    if (companies.length > 1 && (!company || words.change)) {
      const picked = words.change || words.number === null ? undefined : companies[words.number - 1];
      if (!(await finish(picked ? 'done' : 'asked', picked?.id))) return { then: 'nothing' };
      if (!picked) return { then: 'say', to, text: which(t, companies) };
      const again = await repo.releaseAsked(client, sender.userId);
      return again.length > 0 ? { then: 'answer', userId: sender.userId, again } : { then: 'say', to, text: t('whatsapp.companyPicked' as never, { company: picked.name }) };
    }

    const kind: PortalUploadKind | null = words.kind ?? (words.number === null ? null : (KIND_ANSWERS[words.number - 1] ?? null));
    if (!kind && !words.period) {
      if (!(await finish('ignored'))) return { then: 'nothing' };
      return { then: 'say', to, text: t('whatsapp.help' as never, { company: company!.name }) };
    }
    const run = await repo.lastRun(client, sender.userId, company!.id);
    // A photo with "sales" written next to it already said what it is; the answer is about the ones that did not.
    const unsaid = run.filter((p) => {
      const said = readWords(p.caption ?? '', todayIst());
      return !said.kind && !said.period;
    });
    const ctx = run.length > 0 ? await sessionOf(client, sender.userId, company!.id) : null;
    const moved = ctx ? await uploads.relabel(ctx, (unsaid.length > 0 ? unsaid : run).map((p) => p.id), { kind, period: words.period }) : [];
    await tenancyService.openJobPlatformSession(client);
    if (!(await finish('done', company!.id))) return { then: 'nothing' };
    if (moved.length === 0) return { then: 'say', to, text: t('whatsapp.nothingToMark' as never) };
    const last = moved[0]!;
    return { then: 'say', to, text: t('whatsapp.marked' as never, { count: moved.length, kind: kindName(t, last.kind), period: periodLabel(last.period, locale) }) };
  });
}

/** After the last try: the file stays unsaved, and the sender is told instead of left guessing. */
export async function giveUp(pool: Pool, id: string): Promise<string | null> {
  return inTx(pool, async (client) => {
    const message = await repo.findReceived(client, id);
    if (!message) return null;
    const mobile = message.from ? mobileOf(message.from) : null;
    const userId = message.userId ?? (mobile ? (await repo.findSender(client, { email: loginIdToEmail(mobile) }))?.userId : undefined);
    await repo.finish(client, id, { state: 'failed', ...(userId ? { userId } : {}) });
    return userId ?? null;
  });
}

// ------------------------------------------------------------------ answers

/** One message about everything that came in since the last one: what was saved, for whom, and what we still need to know. */
export async function answer(pool: Pool, userId: string): Promise<void> {
  await inTx(pool, async (client) => {
    const sender = await repo.findSender(client, { userId });
    const rows = await repo.listUnanswered(client, userId);
    if (!sender || rows.length === 0) return;
    const { t, locale } = say(sender.locale);
    const lines: string[] = [];
    const count = (state: repo.MessageState): number => rows.filter((r) => r.state === state).length;

    const saved = rows.filter((r) => r.state === 'saved');
    for (const companyId of new Set(saved.map((r) => r.companyId))) {
      const here = saved.filter((r) => r.companyId === companyId);
      const periods = [...new Set(here.flatMap((r) => (r.period ? [periodLabel(r.period, locale)] : [])))].join(', ');
      lines.push(t('whatsapp.saved' as never, { count: here.length, company: here[0]!.companyName ?? '', period: periods }));
    }
    if (count('duplicate') > 0) lines.push(t('whatsapp.duplicate' as never, { count: count('duplicate') }));
    if (count('refused') > 0) lines.push(t('whatsapp.refused' as never));
    if (count('failed') > 0) lines.push(t('whatsapp.failed' as never, { count: count('failed') }));
    if (count('asked') > 0) lines.push(which(t, await companiesOf(client, userId)));
    else if (saved.some((r) => r.kind === 'other')) {
      lines.push([t('whatsapp.whichKind' as never), ...KIND_ANSWERS.map((k, i) => `${i + 1}. ${kindName(t, k)}`)].join('\n'), t('whatsapp.otherMonth' as never));
    }
    await repo.markAnswered(client, rows.map((r) => r.id));
    // Sent inside the transaction on purpose: if it fails, the rows stay unanswered and the queue tries again.
    await sendText(config(), addressOf(sender), lines.join('\n\n'));
  });
}

export const hasUnanswered = (pool: Pool, userId: string): Promise<boolean> => inTx(pool, async (client) => (await repo.listUnanswered(client, userId)).length > 0);

export const reply = (to: string, text: string): Promise<void> => sendText(config(), to, text);
export const strangerText = (): string => ['en', 'hi'].map((l) => say(l).t('whatsapp.stranger' as never) as string).join('\n\n');

// ------------------------------------------------------------------ for the app

export async function view(client: PoolClient, userId: string): Promise<PortalWhatsAppView> {
  const number = whatsappConfig()?.number ?? null;
  const mobile = mobileOf(emailToLoginId((await repo.findSender(client, { userId }))?.email ?? ''));
  return { number, from: mobile };
}
