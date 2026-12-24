import {
  aiAgreementBody,
  aiBankLinesBody,
  aiBooksCheckBody,
  aiClientAnswer,
  aiDecisionBody,
  aiKeyBody,
  aiLanguageBody,
  aiLatest,
  aiLatestQuery,
  aiPaperBody,
  aiQuestionBody,
  aiReminderBody,
  aiRun,
  aiRunId,
  aiSaleWordsBody,
  aiSettingsBody,
  aiSettingsView,
  aiStatus,
  aiSwitchBody,
  aiTestResult,
  aiUsageView,
  applyAiBankLinesBody,
  applyAiBankLinesResult,
  type AiBankLines,
  type AiClientFilter,
} from '@books/shared';
import type { FastifyRequest } from 'fastify';
import type { ZodTypeAny } from 'zod';

import * as runs from './ai.runs.service.js';
import * as settings from './ai.settings.service.js';
import type { AskedFeature, WideCtx } from './ai.types.js';
import { applyBankLines } from './features/bank-lines.js';
import { answerClients } from './features/client-question.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS, type FastifyPluginAsyncZod } from '../../common/http.js';
import { companyGuard, moduleCtx } from '../../common/module-kit.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import { firmGuard } from '../ca-workspace/ca-workspace.controller.js';

/**
 * M57 - help from an outside AI. Asking answers at once with a waiting run; the app then looks at that run until it is
 * done. The low limits are there because every question costs money.
 */
const tags = ['ai'];
const requiredFeature = 'feature.assistant' as const;
const rateLimit = { max: 20, timeWindow: '1 minute' };

function askerOf(request: FastifyRequest): runs.Asker {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return { client: request.pg, userId: request.auth.userId, tenancy: request.tenancy };
}
const wideOf = (request: FastifyRequest): WideCtx => ({ client: askerOf(request).client, userId: askerOf(request).userId });
const idOf = (request: FastifyRequest): string => (request.params as { id: string }).id;
async function platformGuard(request: FastifyRequest): Promise<void> {
  if (askerOf(request).tenancy.scopeType !== 'platform') throw new AppError('TENANCY_SCOPE_FORBIDDEN');
}

export const aiRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/ai/status', { config: { selfService: true, requiredFeature: null }, schema: { tags, summary: 'Whether AI help can be used here', response: { 200: aiStatus } } }, async (request) => {
    const a = askerOf(request);
    return runs.status(a.client, a.tenancy, a.tenancy.companyId === null || !a.tenancy.via ? null : await moduleCtx(request));
  });
  app.put(
    '/ai/agreement',
    { config: { requiredPermission: 'portal.edit', requiredFeature: null }, preValidation: companyGuard, schema: { tags, summary: "The customer's yes or no to AI", body: aiAgreementBody, response: { 200: aiStatus } } },
    async (request) => {
      const ctx = await moduleCtx(request);
      await runs.setAgreement(ctx, request.body);
      return runs.status(ctx.client, askerOf(request).tenancy, ctx);
    },
  );

  // ---- asking, inside one company. `once`: the same paper is not read, and paid for, twice.
  const company: [string, AskedFeature, PermissionKey, ZodTypeAny, string, boolean?][] = [
    ['/ai/bill-read', 'bill_read', 'portal.view', aiPaperBody, 'Read a bill someone sent', true],
    ['/ai/photo-check', 'photo_check', 'portal.create', aiPaperBody, 'Is this photo good enough to read', true],
    ['/ai/sale-words', 'sale_words', 'sales.create', aiSaleWordsBody, 'Turn a sentence into a bill'],
    ['/ai/bank-lines', 'bank_lines', 'statement.edit', aiBankLinesBody, 'Suggest who the open bank lines are'],
    ['/ai/books-check', 'books_check', 'reports.view', aiBooksCheckBody, 'Look over one month for mistakes'],
    ['/ai/reminder-text', 'reminder_text', 'sales.share', aiReminderBody, 'Write a payment reminder'],
    ['/ai/business-note', 'business_note', 'company.view', aiLanguageBody, 'Last month in simple words'],
  ];
  for (const [url, feature, requiredPermission, body, summary, once = false] of company) {
    app.post(
      url,
      { config: { requiredPermission, requiredFeature, rateLimit }, preValidation: companyGuard, schema: { tags, summary, body, response: { 202: aiRun } } },
      async (request, reply) => reply.status(HTTP_STATUS.ACCEPTED).send(await runs.askForCompany(await moduleCtx(request), feature, request.body as object, once)),
    );
  }
  app.post(
    '/ai/runs/:id/apply-bank-lines',
    { config: { requiredPermission: 'statement.edit', requiredFeature }, preValidation: companyGuard, schema: { tags, summary: 'Place the ticked bank lines', params: aiRunId, body: applyAiBankLinesBody, response: { 200: applyAiBankLinesResult } } },
    async (request) => {
      const asker = askerOf(request);
      const run = await runs.findOwn(asker, request.params.id, true);
      if (run.feature !== 'bank_lines' || run.state !== 'done') throw new AppError('AI_RUN_NOT_READY');
      const placed = await applyBankLines(await moduleCtx(request), run.result as AiBankLines, request.body.txnIds);
      if (placed > 0) await runs.decide(asker, run.id, 'accepted');
      return { placed };
    },
  );

  // ---- the accounting firm
  app.post(
    '/ai/client-question',
    { config: { requiredPermission: 'company.view', requiredFeature, rateLimit }, preValidation: firmGuard, schema: { tags, summary: 'Ask about the customers of the firm', body: aiQuestionBody, response: { 202: aiRun } } },
    async (request, reply) => reply.status(HTTP_STATUS.ACCEPTED).send(await runs.askWide(wideOf(request), 'client_question', askerOf(request).tenancy.caFirmId, request.body)),
  );
  app.get(
    '/ai/client-answers/:id',
    { config: { requiredPermission: 'company.view', requiredFeature }, preValidation: firmGuard, schema: { tags, summary: 'The customers a question is about', params: aiRunId, response: { 200: aiClientAnswer } } },
    async (request) => {
      const asker = askerOf(request);
      const run = await runs.findOwn(asker, request.params.id);
      if (run.feature !== 'client_question' || run.state !== 'done') throw new AppError('AI_RUN_NOT_READY');
      return answerClients({ ...asker, ip: request.ip, requestId: request.id }, run.result as AiClientFilter);
    },
  );

  // ---- the answers: a person's own only, so no permission of its own
  app.get('/ai/runs/:id', { config: { selfService: true, requiredFeature: null }, schema: { tags, summary: 'One answer', params: aiRunId, response: { 200: aiRun } } }, async (request) => runs.getRun(askerOf(request), idOf(request)));
  app.get('/ai/latest', { config: { selfService: true, requiredFeature: null }, schema: { tags, summary: 'My last answer of a kind', querystring: aiLatestQuery, response: { 200: aiLatest } } }, async (request) =>
    runs.latest(askerOf(request), request.query.feature),
  );
  app.post(
    '/ai/runs/:id/decision',
    { config: { selfService: true, requiredFeature: null }, schema: { tags, summary: 'Say whether an answer was used', params: aiRunId, body: aiDecisionBody, response: { 200: aiRun } } },
    async (request) => runs.decide(askerOf(request), request.params.id, request.body.decision),
  );
};

export const aiAdminRoutes: FastifyPluginAsyncZod = async (app) => {
  const view = { config: { requiredPermission: 'settings.view' as const }, preValidation: platformGuard };
  const edit = { config: { requiredPermission: 'settings.edit' as const }, preValidation: platformGuard };
  const ctxOf = (request: FastifyRequest): settings.AiAdminCtx => ({ client: askerOf(request).client, actor: { userId: askerOf(request).userId, ip: request.ip, requestId: request.id } });
  const response = { 200: aiSettingsView };

  app.get('/admin/ai/settings', { ...view, schema: { tags, summary: 'The AI company, its models and limits', response } }, async (request) => settings.getSettings(ctxOf(request)));
  app.put('/admin/ai/settings', { ...edit, schema: { tags, summary: 'Change the AI company, models and limits', body: aiSettingsBody, response } }, async (request) => settings.saveSettings(ctxOf(request), request.body));
  app.put('/admin/ai/key', { ...edit, schema: { tags, summary: "Enter the AI company's key", body: aiKeyBody, response } }, async (request) => settings.setKey(ctxOf(request), request.body.key));
  app.delete('/admin/ai/key', { ...edit, schema: { tags, summary: 'Remove the key and switch AI off', response } }, async (request) => settings.removeKey(ctxOf(request)));
  app.put('/admin/ai/switch', { ...edit, schema: { tags, summary: 'Switch AI on or off for everyone', body: aiSwitchBody, response } }, async (request) => settings.setOn(ctxOf(request), request.body.on));
  app.post('/admin/ai/test', { config: { ...edit.config, rateLimit: { max: 10, timeWindow: '1 minute' } }, preValidation: platformGuard, schema: { tags, summary: 'Try the key with a made-up question', response: { 200: aiTestResult } } }, async (request) =>
    settings.test(ctxOf(request)),
  );
  app.get('/admin/ai/usage', { ...view, schema: { tags, summary: 'What AI cost this month', response: { 200: aiUsageView } } }, async (request) => settings.usage(ctxOf(request)));
  app.post(
    '/admin/ai/improve-note',
    { config: { requiredPermission: 'audit.view', rateLimit }, preValidation: platformGuard, schema: { tags, summary: 'What to improve next', response: { 202: aiRun } } },
    async (request, reply) => reply.status(HTTP_STATUS.ACCEPTED).send(await runs.askWide(wideOf(request), 'improve_note', null, {})),
  );
};
