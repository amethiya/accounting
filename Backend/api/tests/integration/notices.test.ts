import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type Reply, type TestCompany } from './helpers/specialist.js';
import { addDays, todayIst } from '../../src/modules/notifications/notifications.dates.js';

let h: Harness;
let c: TestCompany;
const today = todayIst();
const day = (n: number) => addDays(today, n);
const body = (over: object = {}) => ({ tax: 'gst', subject: 'Difference in input tax credit', reference: 'ZD270125000001X', section: '61', period: '2025-26', receivedOn: day(-10), replyBy: day(5), demand: '45000', handlerId: null, notes: null, ...over });
const create = (over: object = {}) => c.ok(c.post('/notices', body(over)));
const fields = (r: Reply) => Object.keys(r.body.error.fieldIssues);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');

let notice: { id: string; version: number; files: Array<{ id: string; kind: string; fileName: string }> };

beforeAll(async () => {
  h = await startHarness();
  c = await h.company([]);
}, 60_000);
afterAll(() => h.close());

describe('tax notices', () => {
  it('checks the dates and the person', async () => {
    expect(fields(await c.post('/notices', body({ replyBy: day(-11) })))).toEqual(['replyBy']);
    expect(fields(await c.post('/notices', body({ receivedOn: day(1) })))).toEqual(['receivedOn']);
    expect(fields(await c.post('/notices', body({ subject: ' ' })))).toEqual(['subject']);
    expect(fields(await c.post('/notices', body({ handlerId: '00000000-0000-4000-8000-000000000001' })))).toEqual(['handlerId']);
  });

  it('saves a notice and sorts open ones by reply date', async () => {
    notice = (await create()) as typeof notice;
    expect(notice).toMatchObject({ code: 'NT-00001', status: 'open', daysLeft: 5, demand: '45000.00', files: [] });
    await create({ subject: 'Late one', tax: 'income_tax', replyBy: day(-2), demand: null });
    await create({ subject: 'Far off', tax: 'tds', replyBy: day(40), demand: '100.50' });
    const list = async (q: string) => (await c.ok(c.get(`/notices${q}`))).data.map((n: { subject: string }) => n.subject);
    expect(await list('')).toEqual(['Late one', 'Difference in input tax credit', 'Far off']);
    expect(await list('?show=late')).toEqual(['Late one']);
    expect(await list('?show=soon')).toEqual(['Difference in input tax credit']);
    expect(await list('?tax=tds')).toEqual(['Far off']);
    expect(await list('?search=ZD2701&show=all')).toHaveLength(3);
    expect(await list('?mine=true')).toEqual([]);
    expect(await c.ok(c.get('/notices/summary'))).toEqual({ open: 3, late: 1, soon: 1, demand: '45100.50' });
  });

  it('keeps its papers, opens them safely and hides a removed one', async () => {
    const up = await c.upload(`/notices/${notice.id}/files`, { kind: 'notice' }, [{ name: 'notice.pdf', content: PDF }]);
    expect(up.status, JSON.stringify(up.body)).toBe(201);
    notice = up.body;
    expect(notice.files).toEqual([expect.objectContaining({ kind: 'notice', fileName: 'notice.pdf', contentType: 'application/pdf' })]);
    const file = `/notices/${notice.id}/files/${notice.files[0]!.id}`;
    expect((await c.get(`${file}/content`)).status).toBe(200);

    expect(fields(await c.upload(`/notices/${notice.id}/files`, { kind: 'other' }, [{ name: 'a.pdf', content: PDF }]))).toEqual(['kind']);
    expect((await c.upload(`/notices/${notice.id}/files`, { kind: 'reply' }, [{ name: 'a.pdf', content: Buffer.from('MZ not a pdf') }])).body.error.reason).toBe('DOCUMENT_FILE_TYPE_UNSUPPORTED');
    const other = await h.company([]);
    expect((await other.get(`${file}/content`)).status).toBe(404);

    expect((await c.ok(c.del(file))).files).toEqual([]);
    expect((await c.get(`${file}/content`)).status).toBe(404);
    expect((await c.del(file)).status).toBe(404);
  });

  it('goes from open to replied to closed, and back when the office writes again', async () => {
    const path = `/notices/${notice.id}`;
    let n = await c.ok(c.get(path));
    expect((await c.post(`${path}/reply`, { repliedOn: today, reply: 'Paid with DRC-03.', version: n.version + 5 })).body.error.reason).toBe('MODULE_VERSION_CONFLICT');
    expect(fields(await c.post(`${path}/reply`, { repliedOn: day(-11), reply: 'x', version: n.version }))).toEqual(['repliedOn']);
    n = await c.ok(c.post(`${path}/reply`, { repliedOn: today, reply: 'Paid with DRC-03.', replyReference: 'ARN-1', version: n.version }));
    expect(n).toMatchObject({ status: 'replied', reply: 'Paid with DRC-03.', replyReference: 'ARN-1', daysLeft: null });
    expect(await c.ok(c.get('/notices/summary'))).toMatchObject({ open: 2, soon: 0, demand: '45100.50' });
    n = await c.ok(c.post(`${path}/close`, { closedOn: today, outcome: 'paid', version: n.version }));
    expect(n).toMatchObject({ status: 'closed', outcome: 'paid' });
    expect((await c.put(path, { ...body(), version: n.version })).body.error.reason).toBe('MODULE_STATE_INVALID');
    expect((await c.ok(c.get('/notices/summary'))).demand).toBe('100.50');
    n = await c.ok(c.post(`${path}/reopen`, { version: n.version }));
    expect(n).toMatchObject({ status: 'open', closedOn: null, outcome: null, reply: 'Paid with DRC-03.' });
    n = await c.ok(c.put(path, { ...body({ replyBy: day(30) }), version: n.version }));
    expect(n).toMatchObject({ replyBy: day(30), daysLeft: 30 });
  });
});

describe('who sees them', () => {
  it('is closed to roles that do not deal with the tax office', async () => {
    for (const role of ['sales-user', 'data-entry-operator', 'article-intern']) expect((await (await h.as(role)).get('/notices')).body.error.reason).toBe('RBAC_PERMISSION_MISSING');
  });

  it('lets a notice be given to someone who works on these books, and the firm see its clients\' notices only', async () => {
    const owner = await h.as('business-owner');
    const { people } = (await owner.get('/notices/people')).body;
    expect(people.length).toBeGreaterThan(0);
    const mark = `Firm list ${Date.now()}`;
    const made = await owner.post('/notices', body({ subject: mark, handlerId: people[0].id }));
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body.handler).toEqual(people[0]);
    await create({ subject: mark });

    const firm = await h.asFirm('ca-owner');
    const seen = await firm.get(`/practice/notices?search=${encodeURIComponent(mark)}`);
    expect(seen.status, JSON.stringify(seen.body)).toBe(200);
    expect(seen.body.data).toEqual([expect.objectContaining({ subject: mark, company: expect.objectContaining({ name: expect.any(String) }) })]);
    expect(seen.body.summary.open).toBeGreaterThan(0);
    expect((await c.get('/practice/notices')).body.error.reason).toBe('TENANCY_SCOPE_REQUIRED');
  });
});
