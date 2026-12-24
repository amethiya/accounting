import type { AiAgreementBody, AiFeature, AiProblem, AiRun, AiStatus, AiTier } from '@books/shared';
import type { Pool, PoolClient } from 'pg';

import { FEATURES } from './ai.features.js';
import { AiCallError, askProvider, type AiTokens } from './ai.providers.js';
import * as repo from './ai.repository.js';
import { toJsonSchema } from './ai.schema.js';
import { blockedBy, connectionOf, costOf } from './ai.settings.service.js';
import { AiStop, type AskedFeature, type CompanyCtx, type CompanyFeature, type FeatureDefinition, type Question, type WideCtx } from './ai.types.js';
import { afterCommit, takeAfterCommit, trackRequestClient } from '../../common/after-commit.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { auditModule, requirePermission } from '../../common/module-kit.js';
import { enqueueAi } from '../../jobs/queues.js';
import * as reviewService from '../review/review.service.js';
import { companyHasFeature, getEntitlements } from '../subscriptions/subscriptions.entitlements.js';
import { asPlatform } from '../subscriptions/subscriptions.scope.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * One question to the AI company, from "asked" to "answered". A request only writes the question down; the worker reads the
 * data as the person who asked, sends it with no database connection held, checks the answer and stores it for that person
 * to accept or not. Nothing here writes to the books.
 */
const PLAN_FEATURE = 'feature.assistant';

// ------------------------------------------------------------------ may it be used here

export async function status(client: PoolClient, tenancy: TenancyContext, company: CompanyCtx | null): Promise<AiStatus> {
  const { on, agreement } = await asPlatform(client, async () => ({ on: (await repo.settings(client)).on, agreement: company ? await repo.agreement(client, company.companyId) : null }));
  const inPlan = !(await getEntitlements(client, tenancy)).lockedFeatures.includes(PLAN_FEATURE);
  return {
    on,
    inPlan,
    company: company && {
      agreed: agreement?.agreed ?? false,
      by: agreement?.side ?? null,
      name: agreement?.name ?? null,
      at: agreement?.at.toISOString() ?? null,
      canChange: company.permissions.has('portal.edit'),
      needsWritten: company.via.scopeType !== 'company',
    },
  };
}

/** Someone of the business agrees for it; the accountant may too, once they say they hold the customer's written permission. */
export async function setAgreement(ctx: CompanyCtx, body: AiAgreementBody): Promise<void> {
  const side = ctx.via.scopeType === 'company' ? 'owner' : 'firm';
  if (body.agreed && side === 'firm' && !body.written) throw new AppError('AI_WRITTEN_NEEDED');
  await repo.saveAgreement(ctx.client, ctx.companyId, { agreed: body.agreed, side, userId: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.AI_AGREEMENT_CHANGED, 'ai_agreement', ctx.companyId, { agreed: body.agreed, side });
}

export const hasAgreed = async (client: PoolClient, companyId: string): Promise<boolean> => (await repo.agreement(client, companyId))?.agreed ?? false;
/** For code that uses AI only where it is allowed, such as reading a scanned statement. */
export const allowedIn = async (client: PoolClient, companyId: string): Promise<boolean> => (await hasAgreed(client, companyId)) && (await companyHasFeature(client, companyId, PLAN_FEATURE));

// ------------------------------------------------------------------ asking

const refusal = (problem: AiProblem): AppError => new AppError(problem === 'off' ? 'AI_OFF' : 'AI_LIMIT_REACHED');

const viewOf = (r: repo.RunRow): AiRun =>
  ({ id: r.id, feature: r.feature, state: r.state, problem: r.problem, result: r.result, decided: r.decided, createdAt: r.createdAt.toISOString() }) as AiRun;

async function assertOpen(client: PoolClient, companyId: string | null): Promise<void> {
  const problem = await asPlatform(client, async () => blockedBy(client, await repo.settings(client), companyId));
  if (problem) throw refusal(problem);
}
async function write(client: PoolClient, run: Parameters<typeof repo.insertRun>[1]): Promise<AiRun> {
  const row = await repo.insertRun(client, run);
  afterCommit(client, () => enqueueAi(row.id));
  return viewOf(row);
}

const companyFeature = (feature: AiFeature): CompanyFeature => {
  const def: FeatureDefinition | undefined = FEATURES[feature as AskedFeature];
  if (def?.over !== 'company') throw new Error(`${feature} is not asked for a company.`);
  return def;
};

/** `once`: an earlier answer to the same question is given again, so it is not paid for twice. */
export async function askForCompany(ctx: CompanyCtx, feature: AskedFeature, input: object, once = false): Promise<AiRun> {
  const def = companyFeature(feature);
  requirePermission(ctx, def.needs);
  await def.check?.(ctx, input as never);
  if (def.sendsData && !(await hasAgreed(ctx.client, ctx.companyId))) throw new AppError('AI_NOT_AGREED');
  if (once) {
    const before = await repo.answerFor(ctx.client, ctx.companyId, feature, input);
    if (before && before.createdBy === ctx.actor.userId) return viewOf(before);
  }
  await assertOpen(ctx.client, ctx.companyId);
  return write(ctx.client, { companyId: ctx.companyId, caFirmId: null, feature, input, userId: ctx.actor.userId });
}
export async function askWide(ctx: WideCtx, feature: AskedFeature, caFirmId: string | null, input: object): Promise<AiRun> {
  await assertOpen(ctx.client, null);
  return write(ctx.client, { companyId: null, caFirmId, feature, input, userId: ctx.userId });
}

export interface Asker {
  client: PoolClient;
  userId: string;
  tenancy: TenancyContext;
}
const placeOf = (t: TenancyContext) => ({ companyId: t.companyId, caFirmId: t.companyId === null ? t.caFirmId : null });

/** Only the person who asked sees an answer, and only from where it was asked. */
export async function findOwn(a: Asker, id: string, lock = false): Promise<repo.RunRow> {
  const row = await repo.findRun(a.client, id, lock);
  const place = placeOf(a.tenancy);
  if (!row || row.createdBy !== a.userId || row.companyId !== place.companyId || row.caFirmId !== place.caFirmId) throw new AppError('AI_RUN_NOT_FOUND');
  return row;
}
export const getRun = async (a: Asker, id: string): Promise<AiRun> => viewOf(await findOwn(a, id));
export async function latest(a: Asker, feature: AiFeature): Promise<{ run: AiRun | null }> {
  const row = await repo.latestRun(a.client, { ...placeOf(a.tenancy), userId: a.userId, feature });
  return { run: row && viewOf(row) };
}
export async function decide(a: Asker, id: string, decision: 'accepted' | 'dismissed'): Promise<AiRun> {
  const row = await findOwn(a, id, true);
  if (row.state !== 'done') throw new AppError('AI_RUN_NOT_READY');
  if (row.decided === null) await repo.decideRun(a.client, id, decision, a.userId);
  return getRun(a, id);
}

// ------------------------------------------------------------------ answering, in the worker

export type OpenSession = (client: PoolClient) => Promise<void>;
export async function inTx<T>(pool: Pool, open: OpenSession, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  trackRequestClient(client);
  try {
    await client.query('BEGIN');
    await open(client);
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
export const asPlatformJob: OpenSession = (client) => tenancyService.openJobPlatformSession(client);

/** Opens the data the way the person who asked sees it now: someone who has lost access since gets nothing. */
async function companyCtx(client: PoolClient, userId: string, companyId: string): Promise<CompanyCtx> {
  const tenancy = await tenancyService.openJobCompanySession(client, userId, companyId);
  if (!tenancy.via) throw new AiStop('gone');
  return reviewService.buildReviewCtx({ client, companyId, userId, tenancy });
}

type InScope = <T>(work: (ctx: never) => Promise<T>) => Promise<T>;
function scopeOf(pool: Pool, run: repo.RunRow, def: FeatureDefinition): InScope {
  return async <T>(work: (ctx: never) => Promise<T>): Promise<T> => {
    if (def.over === 'company') {
      return inTx(pool, async () => undefined, async (client) => {
        const ctx = await companyCtx(client, run.createdBy, run.companyId!);
        requirePermission(ctx, def.needs);
        await def.check?.(ctx, run.input as never);
        if (!(await companyHasFeature(client, ctx.companyId, PLAN_FEATURE))) throw new AiStop('off');
        if (def.sendsData && !(await hasAgreed(client, ctx.companyId))) throw new AiStop('not_agreed');
        return work(ctx as never);
      });
    }
    const open: OpenSession = def.over === 'firm' ? (client) => tenancyService.openJobFirmSession(client, run.caFirmId!) : asPlatformJob;
    return inTx(pool, open, (client) => work({ client, userId: run.createdBy } satisfies WideCtx as never));
  };
}

const NOTHING: repo.Spent = { provider: null, model: null, input: 0, output: 0, cost: '0' };
const NO_TOKENS: AiTokens = { input: 0, output: 0 };

/** Sends one prepared question and checks the shape of the answer. */
export async function send<Out>(s: repo.SettingsRow, q: Pick<Question<Out, never>, 'tier' | 'system' | 'parts' | 'schema' | 'maxTokens'>): Promise<{ answer: Out; spent: repo.Spent }> {
  const spentFor = (tier: AiTier, t: AiTokens): repo.Spent => ({ provider: s.provider, model: s[tier].name, input: t.input, output: t.output, cost: costOf(s, tier, t) });
  const connection = connectionOf(s);
  if (!connection) throw new Unanswered('key', NOTHING);
  try {
    const reply = await askProvider(connection, { model: s[q.tier].name, tier: q.tier, system: q.system, parts: q.parts, schema: toJsonSchema(q.schema), maxTokens: q.maxTokens });
    const answer = q.schema.safeParse(reply.json);
    if (!answer.success) throw new AiCallError('unreadable', false, reply.tokens);
    return { answer: answer.data, spent: spentFor(q.tier, reply.tokens) };
  } catch (error) {
    if (!(error instanceof AiCallError)) throw error;
    throw new Unanswered(error.problem, spentFor(q.tier, error.tokens ?? NO_TOKENS), error.retry);
  }
}
export class Unanswered extends Error {
  constructor(
    readonly problem: AiProblem,
    readonly spent: repo.Spent,
    readonly retry = false,
  ) {
    super(`No answer: ${problem}.`);
  }
}

const problemOf = (error: unknown): AiProblem => {
  if (error instanceof AiStop) return error.problem;
  // Access, the company or the paper went away between asking and answering.
  if (error instanceof AppError) return 'gone';
  return 'unexpected';
};
const tell = (runId: string, error: unknown): void => {
  if (error instanceof AiStop || error instanceof AppError) return;
  console.error(`ai: run ${runId} failed:`, error instanceof Error ? error.message : 'error');
};

/** Throws only when the same question is worth asking again. */
export async function answer(pool: Pool, runId: string, lastAttempt: boolean): Promise<void> {
  const fail = (problem: AiProblem, spent = NOTHING) => inTx(pool, asPlatformJob, (client) => repo.finishRun(client, runId, { problem }, spent));

  const start = await inTx(pool, asPlatformJob, async (client) => {
    const run = await repo.findRun(client, runId);
    if (!run || run.state !== 'waiting') return null;
    const settings = await repo.settings(client);
    return { run, settings, problem: await blockedBy(client, settings, run.companyId) };
  });
  if (!start) return;
  const { run, settings } = start;
  const def = FEATURES[run.feature as AskedFeature] as FeatureDefinition | undefined;
  // `statement_read` is answered where the statement is read; one left waiting was cut off.
  if (!def) return fail('unexpected');
  if (start.problem) return fail(start.problem);

  const inScope = scopeOf(pool, run, def);
  let question: Question<never, never>;
  try {
    question = await inScope((ctx) => def.prepare(ctx, run.input as never) as Promise<Question<never, never>>);
  } catch (error) {
    tell(runId, error);
    return fail(problemOf(error));
  }

  let got: { answer: never; spent: repo.Spent };
  try {
    got = await send(settings, question);
  } catch (error) {
    if (!(error instanceof Unanswered)) throw error;
    if (error.retry && !lastAttempt) throw error;
    return fail(error.problem, error.spent);
  }

  try {
    await inScope(async (ctx) => {
      const result = await question.finish(ctx, got.answer);
      await repo.finishRun((ctx as WideCtx).client, runId, { result }, got.spent);
    });
  } catch (error) {
    tell(runId, error);
    await fail(problemOf(error), got.spent);
  }
}

/** After every attempt failed in a way nobody foresaw. */
export const giveUp = (pool: Pool, runId: string): Promise<void> => inTx(pool, asPlatformJob, (client) => repo.finishRun(client, runId, { problem: 'unexpected' }, NOTHING));

/** Questions a stopped server left behind: the recent ones are asked again, the old ones are closed. */
export async function pickUp(pool: Pool): Promise<string[]> {
  const waiting = await inTx(pool, asPlatformJob, (client) => repo.waitingRuns(client));
  for (const run of waiting.filter((r) => r.old)) await giveUp(pool, run.id);
  return waiting.filter((r) => !r.old).map((r) => r.id);
}
