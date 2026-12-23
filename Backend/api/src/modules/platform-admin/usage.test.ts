import { usageAreaOf, type AdminUsageView } from '@books/shared';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';

import { usageHints } from './usage.hints.js';
import { countersFor, UsageRecorder, workplaceOf } from './usage.recorder.js';
import type { TenancyContext } from '../../common/context.js';

const tenancy = (over: Partial<TenancyContext>): TenancyContext => ({ scopeType: 'company', scopeId: 'c1', companyId: 'c1', partnerId: null, caFirmId: null, via: null, ...over });
const area = (over: Partial<AdminUsageView['areas'][number]>): AdminUsageView['areas'][number] => ({
  area: 'sales', people: 10, previousPeople: 10, firms: 1, changes: 100, corrections: 0, planBlocks: 0, failures: 0, slow: 0, ...over,
});

describe('usageAreaOf', () => {
  it.each([
    ['/api/v1/sales/invoices/:id', 'GET', 'sales'],
    ['/api/v1/practice/tasks', 'GET', 'firm_tasks'],
    ['/api/v1/practice/clients', 'GET', 'client_overview'],
    ['/api/v1/practice/portal/uploads', 'GET', null],
    ['/api/v1/portal/uploads/:id/use', 'POST', 'client_portal'],
    ['/api/v1/ca-firms/:firmId/members', 'GET', 'team'],
    ['/api/v1/reports/itr-pack', 'GET', 'year_end'],
    ['/api/v1/reports/trial-balance', 'GET', 'reports'],
    ['/api/v1/masters/items', 'POST', 'masters'],
  ])('%s %s belongs to %s', (route, method, expected) => {
    expect(usageAreaOf(route, method)).toBe(expected);
  });

  it('does not count sign-in, the bell, half-matching names, or lists other screens read', () => {
    expect(usageAreaOf('/api/v1/auth/me', 'GET')).toBeNull();
    expect(usageAreaOf('/api/v1/notifications/unread-count', 'GET')).toBeNull();
    expect(usageAreaOf('/api/v1/salesforce', 'GET')).toBeNull();
    expect(usageAreaOf('/api/v1/masters/items', 'GET')).toBeNull();
  });
});

describe('what a request counts as', () => {
  const count = (method: string, status: number, reason: string | null = null, ms = 10) => Object.entries(countersFor({ method, status, reason, ms })).flatMap(([k, n]) => (n ? [k] : []));
  it('tells opening, saving, correcting, a locked feature and a fault apart', () => {
    expect(count('GET', 200)).toEqual(['opens']);
    expect(count('POST', 201)).toEqual(['changes']);
    expect(count('POST', 422)).toEqual(['corrections']);
    expect(count('POST', 403, 'PLAN_FEATURE_NOT_INCLUDED')).toEqual(['planBlocks']);
    expect(count('POST', 409, 'PLAN_LIMIT_REACHED')).toEqual(['planBlocks']);
    expect(count('GET', 500)).toEqual(['failures']);
    expect(count('GET', 200, null, 5000)).toEqual(['opens', 'slow']);
    expect(count('GET', 403, 'RBAC_PERMISSION_MISSING')).toEqual([]);
    expect(count('GET', 404)).toEqual([]);
  });

  it('counts for the workplace that let the person in, and never for platform staff', () => {
    expect(workplaceOf(tenancy({ via: { scopeType: 'ca_firm', scopeId: 'f1' } }))).toEqual({ audience: 'accountant', caFirmId: 'f1', partnerId: null });
    expect(workplaceOf(tenancy({ via: { scopeType: 'company', scopeId: 'c1' } }))).toMatchObject({ audience: 'business' });
    expect(workplaceOf(tenancy({ via: { scopeType: 'platform', scopeId: null } }))).toBeNull();
    expect(workplaceOf(tenancy({ scopeType: 'platform', scopeId: null, companyId: null }))).toBeNull();
  });
});

describe('UsageRecorder', () => {
  const who = { userId: 'u1', tenancy: tenancy({ via: { scopeType: 'ca_firm', scopeId: 'f1' } }) };
  const saved = countersFor({ method: 'POST', status: 201, reason: null, ms: 1 });

  it('adds up one person, place, part and day (Indian time) and writes them together', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const recorder = new UsageRecorder({ connect: async () => ({ query, release: vi.fn() }) } as unknown as Pool);
    recorder.add(who, 'sales', saved, new Date('2026-12-23T18:00:00Z'));
    recorder.add(who, 'sales', saved, new Date('2026-12-23T18:29:00Z'));
    recorder.add(who, 'sales', saved, new Date('2026-12-23T18:31:00Z')); // already the 24th in India
    expect(recorder.pending).toBe(2);
    await recorder.flush();
    const insert = query.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO usage_daily'));
    expect((JSON.parse(insert![1][0]) as { day: string; changes: number }[]).map((r) => [r.day, r.changes])).toEqual([['2026-12-23', 2], ['2026-12-24', 1]]);
    expect(recorder.pending).toBe(0);
  });

  it('does not touch the database with nothing to save', async () => {
    const connect = vi.fn();
    await new UsageRecorder({ connect } as unknown as Pool).flush();
    expect(connect).not.toHaveBeenCalled();
  });
});

describe('usageHints', () => {
  it('puts faults first, then locked features, then confusing screens and falling use', () => {
    const hints = usageHints([
      area({ area: 'gst', changes: 60, corrections: 40 }),
      area({ area: 'banking', previousPeople: 20, people: 10 }),
      area({ area: 'budgets', planBlocks: 7 }),
      area({ area: 'reports', failures: 3 }),
    ]);
    expect(hints).toEqual([
      { kind: 'broken', area: 'reports', value: 3 },
      { kind: 'wanted', area: 'budgets', value: 7 },
      { kind: 'confusing', area: 'gst', value: 40 },
      { kind: 'falling', area: 'banking', value: 50 },
    ]);
  });

  it('says nothing about small numbers', () => {
    expect(usageHints([area({ changes: 3, corrections: 3, previousPeople: 2, people: 0 })])).toEqual([]);
  });
});
