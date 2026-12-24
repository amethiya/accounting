import type { AiFeature, AiProblem, AiRun, AiStatus } from '@books/shared';
import { vi } from 'vitest';

import { jsonResponse, resetSessionForTest, TEST_USER } from './sessionTestUtils.js';
import { useSessionStore } from '../model/session.store.js';

/** Test-only: AI help switched on, and answers for each address (M57). */
export const aiId = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const AI_AGREED: AiStatus = { on: true, inPlan: true, company: { agreed: true, by: 'owner', name: 'Asha', at: '2026-12-20T05:00:00.000Z', canChange: true, needsWritten: false } };

export const aiRunBody = (feature: AiFeature, result: unknown, n = 90): AiRun =>
  ({ id: aiId(n), feature, state: 'done', problem: null, result, decided: null, createdAt: '2026-12-24T05:00:00.000Z' }) as AiRun;
export const aiFailedBody = (feature: AiFeature, problem: AiProblem, n = 91): AiRun =>
  ({ id: aiId(n), feature, state: 'failed', problem, result: null, decided: null, createdAt: '2026-12-24T05:00:00.000Z' }) as AiRun;

/** Signs in to one company and answers `"METHOD /path"` from `answers`. An address that is not listed answers 404. */
export function startAiServer(answers: Record<string, unknown>, permissions: string[] = []) {
  resetSessionForTest();
  useSessionStore.setState({ status: 'authenticated', accessToken: 'token', user: TEST_USER, permissions, activeCompanyId: aiId(1), actingContext: { kind: 'company', companyId: aiId(1) }, via: { scopeType: 'company', name: 'Acme' } as never });
  const calls: { to: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const { pathname, search } = new URL(url, 'http://test.local');
      const path = Object.keys(answers).find((key) => key.startsWith(`${init?.method ?? 'GET'} `) && (pathname + search).endsWith(key.split(' ')[1]!));
      calls.push({ to: `${init?.method ?? 'GET'} ${pathname}`, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
      return Promise.resolve(path ? jsonResponse(200, answers[path]) : jsonResponse(404, { error: { code: 'NOT_FOUND', message: 'not found' } }));
    }),
  );
  return { calls, sent: (to: string) => calls.filter((c) => c.to.startsWith(to.split(' ')[0]!) && c.to.endsWith(to.split(' ')[1]!)).map((c) => c.body) };
}
