// Side effect first: points the environment at the seeded scratch database.
import './helpers/live-env.js';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startLiveApi, type LiveApi } from './helpers/live-api.js';
import { localLlmProvider, type LlmProvider } from '../../src/modules/assistant/assistant.provider.js';
import type { AssistantCtx } from '../../src/modules/assistant/assistant.service.js';

/** T-5304: the helper answers from the guides, within the person's own permissions. */
describe('assistant', () => {
  let api: LiveApi;
  let A = '';
  const ask = (user: string, question: string, language = 'en') => api.call(user, A, 'post', '/assistant/ask', { question, language });
  const idsOf = (body: { answer: { featureId: string } | null; others: { featureId: string }[] }) => [body.answer?.featureId, ...body.others.map((o) => o.featureId)];

  beforeAll(async () => {
    api = await startLiveApi();
    A = await api.companyId('Demo Company A');
  }, 60_000);
  afterAll(async () => api?.close());

  it('answers with the steps of the right guide and a link', async () => {
    const res = await ask('business-owner', 'How do I raise a credit note?');
    expect(res.status).toBe(200);
    expect(res.body.answer).toMatchObject({ title: 'Credit notes', route: '/sales/credit-notes' });
    expect(res.body.answer.steps.length).toBeGreaterThan(0);
  });

  it('answers in Hindi when asked to', async () => {
    const res = await ask('business-owner', 'क्रेडिट नोट कैसे बनाएँ', 'hi');
    expect(res.body.answer.title).toMatch(/[\u0900-\u097F]/);
  });

  it('guides nobody to a screen their role cannot open', async () => {
    const owner = await ask('business-owner', 'show me the profit and loss');
    expect(idsOf(owner.body)).toContain(owner.body.answer.featureId);
    const sales = await ask('sales-user', 'show me the profit and loss');
    expect(idsOf(sales.body)).not.toContain(owner.body.answer.featureId);
  });

  it('says it does not know instead of guessing', async () => {
    expect((await ask('business-owner', 'what is the weather in Mumbai today')).body).toEqual({ answer: null, others: [] });
  });

  it('refuses an empty or very long question, and someone who is not signed in', async () => {
    expect((await ask('business-owner', ' ')).status).toBe(400);
    expect((await ask('business-owner', 'x'.repeat(301))).status).toBe(400);
    expect((await api.app.inject({ method: 'POST', url: '/api/v1/assistant/ask', payload: { question: 'credit note', language: 'en' } })).statusCode).toBe(401);
  });

  describe('with a language model behind it', () => {
    const withProvider = async (answer: LlmProvider['answer']) => {
      const { ask: run } = await import('../../src/modules/assistant/assistant.service.js');
      const { pool } = await import('../../src/db/client.js');
      const [user] = await api.sql<{ id: string }>("SELECT id FROM users WHERE email = 'demo-business-owner@demo.booksERP.test'");
      const client = await pool.connect();
      try {
        const via = { scopeType: 'company', scopeId: A } as const;
        const tenancy: AssistantCtx['tenancy'] = { ...via, companyId: A, partnerId: null, caFirmId: null, via };
        return await run({ client, userId: user!.id, tenancy }, { question: 'How do I raise a credit note?', language: 'en' }, { answer });
      } finally {
        client.release();
      }
    };

    it('ignores a guide it was not given', async () => {
      expect((await withProvider(async () => ({ guideId: 'made.up', reply: 'Click here' }))).answer).toBeNull();
    });

    it('takes the steps from the guide, never from the model, and shares only the question and guides', async () => {
      let seen: unknown;
      const res = await withProvider(async (input) => {
        seen = input;
        return { ...(await localLlmProvider.answer(input)), reply: 'My own words' };
      });
      expect(res.answer).toMatchObject({ title: 'Credit notes', reply: 'My own words' });
      expect(Object.keys(seen as object).sort()).toEqual(['guides', 'language', 'question']);
      expect(JSON.stringify(seen)).not.toContain('Demo Company');
    });
  });
});
