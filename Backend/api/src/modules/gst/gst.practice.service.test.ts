import { practiceGstStatusQuery, practiceGstStatusResponse } from '@books/shared';
import type { PoolClient } from 'pg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as repo from './gst.practice.repository.js';
import { buildCtx, status } from './gst.practice.service.js';
import * as rulesRepo from './gst.rules.repository.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

vi.mock('./gst.practice.repository.js', () => ({ listClients: vi.fn(), listPeriods: vi.fn() }));
vi.mock('./gst.rules.repository.js', () => ({ resolveAll: vi.fn() }));
vi.mock('../tenancy/tenancy.service.js', () => ({ hasFirmWideReach: vi.fn() }));

/** T-1915: the practice GST status board. Every tile must list exactly the clients it counts. */

const FIRM = '11111111-1111-4111-8111-111111111111';
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const ctx = { client: {} as PoolClient, userId: id(9), firmId: FIRM };

const client = (n: number, name: string, over: Partial<repo.BoardClient> = {}): repo.BoardClient => ({
  companyId: id(n), name, gstin: `27AAAPA000${n}A1Z5`, stateCode: '27', frequency: 'monthly', aatoBand: 'upto_5cr', lastActivityAt: null, ...over,
});
const period = (n: number, returnType: 'gstr1' | 'gstr3b', st: 'prepared' | 'filed', p = '2026-11'): repo.BoardPeriodRow => ({
  companyId: id(n), returnType, period: p, status: st, filedOn: st === 'filed' ? '2026-12-10' : null,
});

/** Runs the query through the real contract, so a filter the API would refuse fails here too. */
const run = (q: Record<string, unknown> = {}) => status(ctx, practiceGstStatusQuery.parse({ period: '2026-11', ...q }));
const names = (r: Awaited<ReturnType<typeof run>>) => r.data.map((x) => x.company.name);

beforeEach(() => {
  // 15 December 2026, IST: the November GSTR-1 (11th) is past due, the GSTR-3B (20th) is not.
  vi.useFakeTimers({ now: new Date('2026-12-15T06:00:00Z') });
  vi.mocked(tenancyService.hasFirmWideReach).mockResolvedValue(true);
  vi.mocked(rulesRepo.resolveAll).mockResolvedValue([
    { key: 'gstr1_due_day_monthly', value: '11' },
    { key: 'gstr3b_due_day_monthly', value: '20' },
    { key: 'gstr1_due_day_quarterly', value: '13' },
    { key: 'gstr3b_due_day_quarterly', value: '22' },
  ] as never);
  vi.mocked(repo.listClients).mockResolvedValue([
    client(1, 'All filed'),
    client(2, 'Both prepared'),
    client(3, 'Nothing done'),
    client(4, 'Only GSTR-1 filed'),
    client(5, 'Quarterly', { frequency: 'quarterly' }),
    client(6, 'No GSTIN', { gstin: null }),
  ]);
  vi.mocked(repo.listPeriods).mockResolvedValue([
    period(1, 'gstr1', 'filed'), period(1, 'gstr3b', 'filed'),
    period(2, 'gstr1', 'prepared'), period(2, 'gstr3b', 'prepared'),
    period(4, 'gstr1', 'filed'),
  ]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('practice GST status board', () => {
  it('counts each tile and matches the response contract', async () => {
    const res = await run();
    expect(practiceGstStatusResponse.parse(res)).toEqual(res);
    expect(res.summary).toEqual({ clients: 6, gstr1Filed: 2, gstr3bFiled: 1, pending: 4, overdue: 2, notRegistered: 1 });
  });

  it.each([
    ['unfiled', 'pending', ['Both prepared', 'Nothing done', 'Only GSTR-1 filed', 'Quarterly']],
    ['gstr1_filed', 'gstr1Filed', ['All filed', 'Only GSTR-1 filed']],
    ['gstr3b_filed', 'gstr3bFiled', ['All filed']],
    ['not_registered', 'notRegistered', ['No GSTIN']],
    ['overdue', 'overdue', ['Both prepared', 'Nothing done']],
  ] as const)('filter %s lists exactly the clients the %s tile counts', async (filter, tile, expected) => {
    const res = await run({ status: filter });
    expect(names(res)).toEqual(expected);
    expect(res.total).toBe(res.summary[tile]);
  });

  it.each([
    ['pending', ['Nothing done', 'Only GSTR-1 filed', 'Quarterly']],
    ['prepared', ['Both prepared']],
    ['filed', ['All filed']],
  ] as const)('keeps the meaning of the earlier filter %s', async (filter, expected) => {
    expect(names(await run({ status: filter }))).toEqual(expected);
  });

  it('marks a return overdue only after its due day, and never once filed', async () => {
    const row = (await run()).data.find((r) => r.company.name === 'Only GSTR-1 filed')!;
    expect(row.gstr1).toEqual({ status: 'filed', filedOn: '2026-12-10', due: '2026-12-11', overdue: false });
    expect(row.gstr3b).toMatchObject({ status: 'open', due: '2026-12-20', overdue: false });
    vi.setSystemTime(new Date('2026-12-11T06:00:00Z'));
    expect((await run()).summary.overdue).toBe(0);
  });

  it('shows a quarterly client its quarter and quarterly due dates', async () => {
    const row = (await run()).data.find((r) => r.company.name === 'Quarterly')!;
    expect(row.period).toBe('2026-Q3');
    expect(row.gstr1).toMatchObject({ due: '2027-01-13', overdue: false });
    expect(vi.mocked(repo.listPeriods).mock.calls[0]?.[2]).toEqual(expect.arrayContaining(['2026-11', '2026-Q3']));
  });

  it('gives a client without a GSTIN no return cells', async () => {
    const row = (await run({ status: 'not_registered' })).data[0]!;
    expect(row).toMatchObject({ registered: false, gstr1: null, gstr3b: null });
  });

  it('searches by name or GSTIN and pages the result while the tiles stay whole', async () => {
    expect(names(await run({ search: 'nothing' }))).toEqual(['Nothing done']);
    expect(names(await run({ search: '27aaapa0002' }))).toEqual(['Both prepared']);
    const second = await run({ page: 2, pageSize: 4 });
    expect(names(second)).toEqual(['Quarterly', 'No GSTIN']);
    expect(second).toMatchObject({ total: 6, totalPages: 2, summary: { clients: 6 } });
  });

  it('defaults to the month before the current one, across a year end', async () => {
    vi.setSystemTime(new Date('2027-01-05T06:00:00Z'));
    vi.mocked(repo.listClients).mockResolvedValue([client(1, 'One')]);
    const res = await status(ctx, practiceGstStatusQuery.parse({}));
    expect(res.data[0]?.period).toBe('2026-12');
  });

  it('limits a caller without firm-wide reach to assigned clients', async () => {
    await run();
    expect(repo.listClients).toHaveBeenLastCalledWith(ctx.client, { firmId: FIRM, userId: ctx.userId, staffOnly: false });
    vi.mocked(tenancyService.hasFirmWideReach).mockResolvedValue(false);
    await run();
    expect(repo.listClients).toHaveBeenLastCalledWith(ctx.client, { firmId: FIRM, userId: ctx.userId, staffOnly: true });
  });

  it('refuses a malformed period and one before GST began', async () => {
    await expect(run({ period: 'nov-2026' })).rejects.toMatchObject({ reason: 'GST_PERIOD_INVALID' });
    await expect(run({ period: '2017-06' })).rejects.toMatchObject({ reason: 'GST_PERIOD_INVALID' });
  });

  it('refuses any scope that is not a CA firm', () => {
    const tenancy = { scopeType: 'company', scopeId: id(1), caFirmId: null } as never;
    expect(() => buildCtx({ client: ctx.client, userId: ctx.userId, tenancy })).toThrow();
  });
});
