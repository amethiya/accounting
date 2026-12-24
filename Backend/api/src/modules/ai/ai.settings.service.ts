import type { AiProblem, AiSettingsBody, AiSettingsView, AiTestResult, AiTier, AiUsageView } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';
import { z } from 'zod';

import { todayIst } from './ai.match.js';
import { AiCallError, askProvider, type AiConnection } from './ai.providers.js';
import * as repo from './ai.repository.js';
import { toJsonSchema } from './ai.schema.js';
import { openKey, sealKey } from './ai.secret.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { fieldError } from '../../common/module-kit.js';
import { recordOn } from '../audit/audit.service.js';

/** The platform's side: which AI company, its key, the limits, and what it costs. Platform sessions only. */
export interface AiAdminCtx {
  client: PoolClient;
  actor: { userId: string; ip?: string; requestId?: string };
}

const TOP_COMPANIES = 10;
const TRY_TIMEOUT_MS = 30_000;

const viewOf = (s: repo.SettingsRow): AiSettingsView => ({
  version: s.version,
  on: s.on,
  provider: s.provider,
  baseUrl: s.baseUrl,
  small: s.small,
  reading: s.reading,
  rupeesPerDollar: s.rupeesPerDollar,
  monthlyLimit: s.monthlyLimit,
  companyLimit: s.companyLimit,
  keyEnding: s.keyEnding,
  tested: s.testedAt && s.testOk !== null ? { at: s.testedAt.toISOString(), ok: s.testOk } : null,
});

const audit = (ctx: AiAdminCtx, action: string, summary: Record<string, unknown>): Promise<void> =>
  recordOn(ctx.client, { action, scopeType: 'platform', scopeId: null, entityType: 'ai_settings', summary }, ctx.actor);

export const getSettings = async (ctx: AiAdminCtx): Promise<AiSettingsView> => viewOf(await repo.settings(ctx.client));

export async function saveSettings(ctx: AiAdminCtx, body: AiSettingsBody): Promise<AiSettingsView> {
  if (body.provider === 'other' && !body.baseUrl) throw fieldError('baseUrl', 'REQUIRED');
  const now = await repo.settings(ctx.client, true);
  if (now.version !== body.version) throw new AppError('MODULE_VERSION_CONFLICT', { current: now.version });
  const baseUrl = body.provider === 'other' ? body.baseUrl : null;
  // A key is only ever sent to the address it was entered for.
  const keepKey = now.provider === body.provider && now.baseUrl === baseUrl;
  await repo.saveSettings(ctx.client, { ...body, baseUrl }, keepKey, ctx.actor.userId);
  await audit(ctx, AUDIT_ACTIONS.AI_SETTINGS_SAVED, { ...body, baseUrl, keyKept: keepKey });
  return getSettings(ctx);
}

export async function setKey(ctx: AiAdminCtx, key: string): Promise<AiSettingsView> {
  await repo.settings(ctx.client, true);
  await repo.saveKey(ctx.client, sealKey(key), key.slice(-4), ctx.actor.userId);
  await audit(ctx, AUDIT_ACTIONS.AI_KEY_CHANGED, {});
  return getSettings(ctx);
}
export async function removeKey(ctx: AiAdminCtx): Promise<AiSettingsView> {
  await repo.settings(ctx.client, true);
  await repo.saveKey(ctx.client, null, null, ctx.actor.userId);
  await audit(ctx, AUDIT_ACTIONS.AI_KEY_REMOVED, {});
  return getSettings(ctx);
}

/** Switching on needs a try that worked with the present settings, so customers never meet a wrong key first. */
export async function setOn(ctx: AiAdminCtx, on: boolean): Promise<AiSettingsView> {
  const now = await repo.settings(ctx.client, true);
  if (on && (now.keyEncrypted === null || now.testOk !== true)) throw new AppError('AI_KEY_NOT_READY');
  if (now.on !== on) {
    await repo.setOn(ctx.client, on, ctx.actor.userId);
    await audit(ctx, AUDIT_ACTIONS.AI_SWITCHED, { on });
  }
  return getSettings(ctx);
}

/** Two tiny made-up questions, one to each model. Nothing of any customer is sent. */
export async function test(ctx: AiAdminCtx): Promise<AiTestResult> {
  const now = await repo.settings(ctx.client);
  const connection = connectionOf(now);
  const answer = z.object({ sum: z.number().int() });
  let problem: AiProblem | null = connection ? null : 'key';
  if (connection) {
    try {
      const tiers: AiTier[] = now.small.name === now.reading.name ? ['small'] : ['small', 'reading'];
      for (const tier of tiers) {
        const reply = await askProvider(connection, {
          model: now[tier].name,
          tier,
          system: 'You add numbers.',
          parts: [{ text: 'What is 2 + 3?' }],
          schema: toJsonSchema(answer),
          maxTokens: 2000,
          timeoutMs: TRY_TIMEOUT_MS,
        });
        if (!answer.safeParse(reply.json).success) problem = 'unreadable';
      }
    } catch (error) {
      if (!(error instanceof AiCallError)) throw error;
      problem = error.problem;
    }
  }
  await repo.saveTest(ctx.client, now.version, problem === null);
  return { ok: problem === null, problem, settings: await getSettings(ctx) };
}

export async function usage(ctx: AiAdminCtx): Promise<AiUsageView> {
  const settings = await repo.settings(ctx.client);
  const features = await repo.usageByFeature(ctx.client);
  const spent = await repo.spentThisMonth(ctx.client, null);
  return {
    month: todayIst().slice(0, 7),
    spent: new Decimal(spent.all).toFixed(2),
    limit: new Decimal(settings.monthlyLimit).toFixed(2),
    asked: features.reduce((n, f) => n + f.asked, 0),
    failed: features.reduce((n, f) => n + f.failed, 0),
    companiesAgreed: await repo.companiesAgreed(ctx.client),
    features,
    companies: await repo.usageByCompany(ctx.client, TOP_COMPANIES),
  };
}

// ------------------------------------------------------------------ for the rest of this module

export function connectionOf(s: repo.SettingsRow): AiConnection | null {
  const key = s.keyEncrypted === null ? null : openKey(s.keyEncrypted);
  return key === null ? null : { provider: s.provider, baseUrl: s.baseUrl, key };
}

/** Why nothing may be asked now, or null. `companyId` null: only the overall limit counts. */
export async function blockedBy(client: PoolClient, s: repo.SettingsRow, companyId: string | null): Promise<AiProblem | null> {
  if (!s.on) return 'off';
  const spent = await repo.spentThisMonth(client, companyId);
  if (new Decimal(spent.all).gte(s.monthlyLimit)) return 'limit';
  if (companyId !== null && new Decimal(spent.company).gte(s.companyLimit)) return 'company_limit';
  return null;
}

/** In rupees, rounded up so a limit is never passed by rounding. */
export function costOf(s: repo.SettingsRow, tier: AiTier, tokens: { input: number; output: number }): string {
  const dollars = new Decimal(tokens.input).mul(s[tier].priceIn).plus(new Decimal(tokens.output).mul(s[tier].priceOut)).div(1_000_000);
  return dollars.mul(s.rupeesPerDollar).toFixed(4, Decimal.ROUND_UP);
}
