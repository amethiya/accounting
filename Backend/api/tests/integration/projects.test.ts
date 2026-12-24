import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';

let h: Harness;
let c: TestCompany;
let customer: string;
let service: string;
let ravi: { id: string; version: number };
let project: { id: string; version: number; [k: string]: unknown };
let time: { id: string; version: number };

const body = (over: object = {}) => ({ name: 'Office fit-out', customerId: customer, billing: 'time', budgetCost: '5000', budgetHours: '20', contractValue: '9000', ...over });
const log = (over: object = {}) => ({ projectId: project.id, personId: ravi.id, date: '2026-06-01', hours: '4', note: 'Site visit', ...over });
const journal = async (amount: string, projectId?: string) =>
  (
    await c.ok(
      c.post('/accounting/vouchers', {
        type: 'journal', date: '2026-06-05', narration: `Travel ${amount}`, post: true,
        lines: [
          { ledgerId: await c.ledgerId('Interest on Loans').catch(() => c.ledgerId('Round Off')), debit: amount, credit: '0', ...(projectId ? { projectId } : {}) },
          { ledgerId: await c.ledgerId('Cash'), debit: '0', credit: amount },
        ],
      }),
    )
  ).id as string;
const figures = async () => (await c.ok(c.get(`/projects/${project.id}`))).figures;

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['projects']);
  customer = (await c.ok(c.post('/masters/parties', { name: 'Asha Traders', partyType: 'customer', stateCode: '27' }))).id;
  service = await c.item('Consulting', { itemType: 'service', hsnCode: undefined, sacCode: '998311', unit: 'HRS' });
}, 60_000);
afterAll(() => h.close());

describe('job costing', () => {
  it('is closed while the feature is off and to a role without it', async () => {
    expect((await (await h.company([])).get('/projects')).body.error.reason).toBe('MODULE_FEATURE_DISABLED');
    expect((await (await h.as('store-user')).get('/projects')).body.error.reason).toBe('RBAC_PERMISSION_MISSING');
  });

  it('keeps people with their rates, each name once', async () => {
    ravi = await c.ok(c.post('/projects/people', { name: 'Ravi', billRate: '1000', costRate: '300' }));
    expect((await c.post('/projects/people', { name: 'RAVI' })).body.error.reason).toBe('MODULE_NAME_TAKEN');
  });

  it('creates a project and checks its dates and customer', async () => {
    project = await c.ok(c.post('/projects', body()));
    expect(project).toMatchObject({ code: 'PR-00001', hours: '0', unbilled: '0.00', figures: { profit: '0.00' }, entries: [] });
    expect(Object.keys((await c.post('/projects', body({ startOn: '2026-06-02', endOn: '2026-06-01' }))).body.error.fieldIssues)).toEqual(['endOn']);
    const supplier = await c.ok(c.post('/masters/parties', { name: 'Only sells', partyType: 'supplier', stateCode: '27' }));
    expect(Object.keys((await c.post('/projects', body({ customerId: supplier.id }))).body.error.fieldIssues)).toEqual(['customerId']);
  });

  it('logs time at the rate of the day', async () => {
    time = await c.ok(c.post('/projects/time', log()));
    await c.ok(c.post('/projects/time', log({ hours: '1.5', billable: false })));
    ravi = await c.ok(c.put(`/projects/people/${ravi.id}`, { name: 'Ravi', billRate: '1200', costRate: '300', version: ravi.version }));
    await c.ok(c.post('/projects/time', log({ hours: '2' })));
    expect(await c.ok(c.get(`/projects/${project.id}`))).toMatchObject({ hours: '7.5', unbilled: '6400.00', figures: { timeCost: '2250.00', profit: '-2250.00' } });
    expect(Object.keys((await c.post('/projects/time', log({ hours: '25' }))).body.error.fieldIssues)).toEqual(['hours']);
    expect(Object.keys((await c.post('/projects/time', log({ date: '2099-01-01' }))).body.error.fieldIssues)).toEqual(['date']);
    time = await c.ok(c.put(`/projects/time/${time.id}`, log({ hours: '5', version: time.version })));
    expect(time).toMatchObject({ hours: '5', amount: '5000.00' });
  });

  it('counts tagged entries by their share, and lines tagged one by one', async () => {
    const voucher = await journal('1000');
    expect((await c.ok(c.get('/projects/entries?search=Travel'))).data[0]).toMatchObject({ id: voucher, expense: '1000.00', shareLeft: '100' });
    const tagged = await c.ok(c.post(`/projects/${project.id}/entries`, { voucherId: voucher, share: '60' }));
    expect(tagged).toMatchObject({ figures: { costs: '600.00' }, entries: [{ share: '60', expense: '600.00' }] });
    const other = await c.ok(c.post('/projects', body({ name: 'Second' })));
    expect(Object.keys((await c.post(`/projects/${other.id}/entries`, { voucherId: voucher, share: '50' })).body.error.fieldIssues)).toEqual(['share']);
    expect((await c.post(`/projects/${other.id}/entries`, { voucherId: randomUUID() })).body.error.reason).toBe('PROJECT_ENTRY_NOT_USABLE');
    await journal('250', project.id);
    expect((await figures()).costs).toBe('850.00');
    await c.ok(c.post(`/projects/entries/${tagged.entries[0].id}/remove`));
    expect((await figures()).costs).toBe('250.00');
  });

  it('bills time and a fixed amount as one draft invoice, and counts it once posted', async () => {
    const open = (await c.ok(c.get(`/projects/time?projectId=${project.id}&show=unbilled`))).data;
    expect(open).toHaveLength(2);
    const { invoiceId } = await c.ok(c.post(`/projects/${project.id}/invoice`, { itemId: service, timeIds: open.map((t: { id: string }) => t.id), fixedAmount: '500' }));
    const draft = await c.ok(c.get(`/sales/invoices/${invoiceId}`));
    expect(draft.lines.map((l: { quantity: string; rate: string }) => [Number(l.quantity), Number(l.rate)]).sort()).toEqual([[1, 500], [2, 1200], [5, 1000]].sort());
    expect(await c.ok(c.get(`/projects/${project.id}`))).toMatchObject({ unbilled: '0.00', figures: { revenue: '0.00' }, entries: [{ voucher: null, invoiceId }] });
    expect((await c.put(`/projects/time/${time.id}`, log({ version: time.version }))).body.error.reason).toBe('PROJECT_TIME_BILLED');
    expect((await c.post(`/projects/time/${time.id}/remove`)).body.error.reason).toBe('PROJECT_TIME_BILLED');
    expect((await c.post(`/projects/${project.id}/invoice`, { itemId: service, timeIds: [time.id] })).body.error.reason).toBe('PROJECT_TIME_BILLED');
    await c.ok(c.post(`/sales/invoices/${invoiceId}/post`, { expectedVersion: draft.version, confirmed: true }));
    expect(await figures()).toMatchObject({ revenue: '7900.00', costs: '250.00', timeCost: '2550.00', profit: '5100.00' });
    const posted = await c.ok(c.get(`/sales/invoices/${invoiceId}`));
    await c.ok(c.post(`/sales/invoices/${invoiceId}/void`, { expectedVersion: posted.version, reason: 'Wrong customer' }));
    expect(await c.ok(c.get(`/projects/${project.id}`))).toMatchObject({ unbilled: '7400.00', figures: { revenue: '0.00' } });
  });

  it('will not bill without a customer or take work once finished', async () => {
    const inner = await c.ok(c.post('/projects', body({ name: 'Own office', customerId: null })));
    expect((await c.post(`/projects/${inner.id}/invoice`, { itemId: service, fixedAmount: '1' })).body.error.reason).toBe('PROJECT_NO_CUSTOMER');
    expect((await c.post(`/projects/${inner.id}/invoice`, { itemId: service })).status).toBe(400);
    await c.ok(c.put(`/projects/${inner.id}`, body({ name: 'Own office', customerId: null, status: 'done', version: inner.version })));
    expect((await c.post('/projects/time', log({ projectId: inner.id }))).body.error.reason).toBe('PROJECT_CLOSED');
    expect((await c.ok(c.get('/projects?status=done'))).total).toBe(1);
  });

  it('reports profit by project and hours by person', async () => {
    const row = (await c.ok(c.get('/projects/profit'))).data.find((r: { id: string }) => r.id === project.id);
    expect(row).toMatchObject({ costs: '250.00', timeCost: '2550.00', budgetCost: '5000.00', budgetHours: '20', hours: '8.5' });
    expect((await c.ok(c.get('/projects/hours?from=2026-06-01&to=2026-06-30'))).data).toEqual([
      { person: { id: ravi.id, name: 'Ravi' }, project: { id: project.id, name: 'Office fit-out' }, hours: '8.5', billableHours: '7', amount: '7400.00' },
    ]);
    expect((await c.ok(c.get('/projects/hours?from=2026-07-01&to=2026-07-31'))).data).toEqual([]);
    expect(await c.outOfBalance()).toBe('0.00');
  });
});
