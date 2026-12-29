import type { GovernmentNumberSource, GstConnectProblem, GstConnectSettingsBody, GstConnectStatus, GstConnectSwitchBody, GstConnectTestResult, GstConnectView } from '@books/shared';
import type { PoolClient } from 'pg';

import { clearTaxProvider } from './gst-connect.cleartax.js';
import * as repo from './gst-connect.repository.js';
import { sampleProvider } from './gst-connect.sample.js';
import { openKey, sealKey } from './gst-connect.secret.js';
import { GstConnectError, type GstProvider } from './gst-connect.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { auditModule, type ModuleCtx } from '../../common/module-kit.js';
import { env } from '../../config/env.js';
import { recordOn } from '../audit/audit.service.js';
import { asPlatform } from '../subscriptions/subscriptions.scope.js';

/**
 * T-7101: the platform's account with an approved GST company, and which companies use it. E-invoices and e-way bills ask
 * `openConnection` for a provider; neither knows which company answers.
 */
export interface ConnectAdminCtx {
  client: PoolClient;
  actor: { userId: string; ip?: string; requestId?: string };
}

/** Only the real account of a real provider gives numbers that count. */
const isPractice = (c: Pick<repo.ConnectionRow, 'provider' | 'isLive'>): boolean => c.provider === 'sample' || !c.isLive;

function providerOf(c: repo.ConnectionRow): GstProvider {
  if (c.provider === 'sample') return sampleProvider;
  const key = c.keyEncrypted === null ? null : openKey(c.keyEncrypted);
  if (key === null) throw new GstConnectError('key');
  return clearTaxProvider({ baseUrl: env.GST_CONNECT_API_URL ?? c.baseUrl!, key });
}

type Cleaner = (client: PoolClient) => Promise<void>;
const cleaners: Cleaner[] = [];
/** Practice numbers are thrown away in every company when the account changes, so none is left beside real ones. */
export function registerPracticeCleaner(cleaner: Cleaner): void {
  cleaners.push(cleaner);
}

// ------------------------------------------------------------------ the platform's side

async function view(ctx: ConnectAdminCtx): Promise<GstConnectView> {
  const c = await repo.connection(ctx.client);
  return {
    version: c.version,
    on: c.on,
    provider: c.provider,
    baseUrl: c.baseUrl,
    isLive: c.isLive,
    keyEnding: c.keyEnding,
    tested: c.testedAt && c.testOk !== null ? { at: c.testedAt.toISOString(), ok: c.testOk } : null,
    companies: await repo.countCompanies(ctx.client),
  };
}
const audit = (ctx: ConnectAdminCtx, action: string, summary: Record<string, unknown>): Promise<void> =>
  recordOn(ctx.client, { action, scopeType: 'platform', scopeId: null, entityType: 'gst_connection', summary }, ctx.actor);

export const getSettings = view;

export async function saveSettings(ctx: ConnectAdminCtx, input: GstConnectSettingsBody): Promise<GstConnectView> {
  const now = await repo.connection(ctx.client, true);
  if (now.version !== input.version) throw new AppError('MODULE_VERSION_CONFLICT', { current: now.version });
  const body = input.provider === 'sample' ? { ...input, baseUrl: null, isLive: false } : input;
  const same = now.provider === body.provider && now.baseUrl === body.baseUrl && now.isLive === body.isLive;
  if (same) return view(ctx);
  // A key is only ever sent to the address and the account it was entered for, and a changed account is tried again first.
  await repo.saveConnection(ctx.client, body, { on: false, key: false }, ctx.actor.userId);
  if (isPractice(now)) for (const clean of cleaners) await clean(ctx.client);
  await audit(ctx, AUDIT_ACTIONS.GST_CONNECT_SETTINGS_SAVED, { provider: body.provider, baseUrl: body.baseUrl, isLive: body.isLive });
  return view(ctx);
}

export async function setKey(ctx: ConnectAdminCtx, key: string): Promise<GstConnectView> {
  await repo.connection(ctx.client, true);
  await repo.saveKey(ctx.client, sealKey(key), key.slice(-4), ctx.actor.userId);
  await audit(ctx, AUDIT_ACTIONS.GST_CONNECT_KEY_CHANGED, {});
  return view(ctx);
}
export async function removeKey(ctx: ConnectAdminCtx): Promise<GstConnectView> {
  await repo.connection(ctx.client, true);
  await repo.saveKey(ctx.client, null, null, ctx.actor.userId);
  await audit(ctx, AUDIT_ACTIONS.GST_CONNECT_KEY_REMOVED, {});
  return view(ctx);
}

export async function setOn(ctx: ConnectAdminCtx, on: boolean): Promise<GstConnectView> {
  const now = await repo.connection(ctx.client, true);
  if (on && now.provider !== 'sample' && (now.keyEncrypted === null || now.testOk !== true)) throw new AppError('GST_CONNECT_NOT_READY');
  if (now.on !== on) {
    await repo.setOn(ctx.client, on, ctx.actor.userId);
    await audit(ctx, AUDIT_ACTIONS.GST_CONNECT_SWITCHED, { on });
  }
  return view(ctx);
}

export async function test(ctx: ConnectAdminCtx): Promise<GstConnectTestResult> {
  const now = await repo.connection(ctx.client);
  let problem: GstConnectProblem | null = null;
  try {
    await providerOf(now).tryAccount();
  } catch (error) {
    if (!(error instanceof GstConnectError)) throw error;
    problem = error.problem;
  }
  await repo.saveTest(ctx.client, now.version, problem === null);
  return { ok: problem === null, problem, settings: await view(ctx) };
}

// ------------------------------------------------------------------ a company's side

export async function status(ctx: Pick<ModuleCtx, 'client' | 'companyId'>): Promise<GstConnectStatus> {
  const c = await asPlatform(ctx.client, () => repo.connection(ctx.client));
  return { available: c.on, on: c.on && (await repo.companyOn(ctx.client, ctx.companyId)), provider: c.provider, practice: isPractice(c) };
}

export async function switchCompany(ctx: ModuleCtx, { on }: GstConnectSwitchBody): Promise<GstConnectStatus> {
  const now = await status(ctx);
  if (on && !now.available) throw new AppError('GST_CONNECT_OFF');
  if (now.on !== on) {
    await repo.setCompanyOn(ctx.client, ctx.companyId, on, ctx.actor.userId);
    await auditModule(ctx, AUDIT_ACTIONS.GST_CONNECT_COMPANY_SWITCHED, 'gst_connection', ctx.companyId, { on, provider: now.provider });
  }
  return status(ctx);
}

export interface OpenConnection {
  practice: boolean;
  /** Runs one call; what goes wrong becomes an error the person can act on. */
  ask<T>(work: (provider: GstProvider) => Promise<T>): Promise<T>;
}

export async function openConnection(ctx: Pick<ModuleCtx, 'client' | 'companyId'>): Promise<OpenConnection> {
  const c = await asPlatform(ctx.client, () => repo.connection(ctx.client));
  if (!c.on || !(await repo.companyOn(ctx.client, ctx.companyId))) throw new AppError('GST_CONNECT_OFF');
  return {
    practice: isPractice(c),
    async ask(work) {
      try {
        return await work(providerOf(c));
      } catch (error) {
        if (!(error instanceof GstConnectError)) throw error;
        if (error.problem === 'refused') throw new AppError('GST_CONNECT_REFUSED', { message: error.says });
        throw new AppError(error.problem === 'key' ? 'GST_CONNECT_KEY' : 'GST_CONNECT_NO_ANSWER');
      }
    },
  };
}

/** Whether a saved number is changed through the connection. Otherwise the user did it on the government site and only records it here. */
export async function reaches(ctx: Pick<ModuleCtx, 'client' | 'companyId'>, number: { source: GovernmentNumberSource | null; practice: boolean }): Promise<boolean> {
  const now = await status(ctx);
  return now.on && number.source === 'direct' && now.practice === number.practice;
}
