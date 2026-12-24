import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';

let h: Harness;
let c: TestCompany;
let itemId: string;
let stages: { id: string; name: string; kind: string; version: number; position: number }[];
let lead: { id: string; version: number; [key: string]: unknown };
const stage = (name: string) => stages.find((s) => s.name === name)!;
const body = (over: object = {}) => ({ name: 'Asha Traders', contactName: 'Asha', phone: '9800000001', email: 'asha@example.com', city: 'Pune', source: 'referral', expectedValue: '25000', items: [{ itemId, quantity: '2', rate: '500' }], ...over });

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['crm', 'quotations']);
  itemId = await c.item('Desk');
  stages = (await c.ok(c.get('/crm/stages'))).data;
}, 60_000);
afterAll(() => h.close());

describe('sales leads', () => {
  it('is closed while the feature is off and to a role without it', async () => {
    expect((await (await h.company([])).get('/crm/leads')).body.error.reason).toBe('MODULE_FEATURE_DISABLED');
    expect((await (await h.as('store-user')).get('/crm/leads')).body.error.reason).toBe('RBAC_PERMISSION_MISSING');
  });

  it('starts with the usual stages, once', async () => {
    expect(stages.map((s) => s.name)).toEqual(['New', 'Contacted', 'Qualified', 'Proposal sent', 'Won', 'Lost']);
    expect((await c.ok(c.get('/crm/stages'))).data).toHaveLength(6);
  });

  it('adds a stage, refuses a repeated name and keeps the last two stages', async () => {
    await c.ok(c.post('/crm/stages', { name: 'Site visit', position: 3 }));
    expect((await c.post('/crm/stages', { name: 'site VISIT', position: 4 })).body.error.reason).toBe('MODULE_NAME_TAKEN');
    const won = stage('Won');
    expect((await c.put(`/crm/stages/${won.id}`, { name: 'Won', position: 5, active: false, version: won.version })).body.error.reason).toBe('LEAD_STAGE_IN_USE');
  });

  it('checks the lead', async () => {
    const bad = await c.post('/crm/leads', body({ name: ' ', email: 'nope' }));
    expect(Object.keys(bad.body.error.fieldIssues).sort()).toEqual(['email', 'name']);
    const item = await c.post('/crm/leads', body({ items: [{ itemId: c.id, quantity: '1', rate: '1' }] }));
    expect(Object.keys(item.body.error.fieldIssues)).toEqual(['items.0.itemId']);
    const owner = await c.post('/crm/leads', body({ ownerId: c.id }));
    expect(Object.keys(owner.body.error.fieldIssues)).toEqual(['ownerId']);
  });

  it('creates a lead in the first stage, shown on the board and in a search', async () => {
    const me = (await c.ok(c.get('/crm/people'))).data[0].id;
    lead = await c.ok(c.post('/crm/leads', body({ ownerId: me })));
    expect(lead).toMatchObject({ code: 'LD-00001', stage: { name: 'New' }, items: [{ quantity: '2', rate: '500', item: { name: 'Desk' } }] });
    const board = await c.ok(c.get('/crm/board'));
    expect(board.columns[0]).toMatchObject({ value: '25000.00', leads: [{ name: 'Asha Traders' }] });
    expect((await c.ok(c.get('/crm/leads?search=98000&mine=true'))).total).toBe(1);
    expect((await c.ok(c.get('/crm/leads?status=won'))).total).toBe(0);
  });

  it('keeps follow-ups until they are done', async () => {
    expect(Object.keys((await c.post(`/crm/leads/${lead.id}/activities`, { kind: 'follow_up', note: 'Call back' })).body.error.fieldIssues)).toEqual(['dueOn']);
    await c.ok(c.post(`/crm/leads/${lead.id}/activities`, { kind: 'follow_up', note: 'Call back', dueOn: '2025-04-10' }));
    const due = (await c.ok(c.get('/crm/follow-ups'))).data;
    expect(due).toMatchObject([{ note: 'Call back', overdue: true, lead: { name: 'Asha Traders' } }]);
    const after = await c.ok(c.post(`/crm/follow-ups/${due[0].id}/done`));
    expect(after.nextFollowUp).toBeNull();
    expect((await c.post(`/crm/follow-ups/${due[0].id}/done`)).body.error.reason).toBe('MODULE_STATE_INVALID');
  });

  it('moves stages, keeps the history, and asks why a lead was lost', async () => {
    lead = await c.ok(c.post(`/crm/leads/${lead.id}/stage`, { stageId: stage('Qualified').id, version: lead.version }));
    expect(Object.keys((await c.post(`/crm/leads/${lead.id}/stage`, { stageId: stage('Lost').id, version: lead.version })).body.error.fieldIssues)).toEqual(['lostReason']);
    expect((await c.post(`/crm/leads/${lead.id}/stage`, { stageId: stage('New').id, version: 1 })).body.error.reason).toBe('MODULE_VERSION_CONFLICT');
    expect((lead['stageHistory'] as { to: string }[]).map((s) => s.to)).toEqual(['Qualified', 'New']);
  });

  it('turns a lead into a customer with a draft quotation, once', async () => {
    expect(Object.keys((await c.post(`/crm/leads/${lead.id}/convert`, { version: lead.version })).body.error.fieldIssues)).toEqual(['stateCode']);
    lead = await c.ok(c.post(`/crm/leads/${lead.id}/convert`, { stateCode: '27', quotation: true, version: lead.version }));
    expect(lead).toMatchObject({ stage: { kind: 'won' }, customer: { name: 'Asha Traders' } });
    const quotation = await c.ok(c.get(`/sales/quotations/${lead['quotationId'] as string}`));
    expect(quotation).toMatchObject({ status: 'draft' });
    expect(quotation.lines).toHaveLength(1);
    expect((await c.post(`/crm/leads/${lead.id}/convert`, { stateCode: '27', version: lead.version })).body.error.reason).toBe('MODULE_STATE_INVALID');
  });

  it('will not start a quotation without items and leaves nothing half done', async () => {
    const bare = await c.ok(c.post('/crm/leads', body({ name: 'Bare lead', items: [], source: 'website' })));
    const res = await c.post(`/crm/leads/${bare.id}/convert`, { stateCode: '27', quotation: true, version: bare.version });
    expect(res.body.error.reason).toBe('LEAD_HAS_NO_ITEMS');
    expect(await c.sql(`SELECT 1 FROM parties WHERE company_id = $1 AND name = 'Bare lead'`, [c.id])).toHaveLength(0);
    await c.ok(c.post(`/crm/leads/${bare.id}/stage`, { stageId: stage('Lost').id, lostReason: 'Price', version: bare.version }));
  });

  it('reports wins, losses and how far leads got', async () => {
    const r = await c.ok(c.get('/crm/report'));
    expect(r.total).toMatchObject({ leads: 2, won: 1, lost: 1, wonValue: '25000.00', winRate: '50.0' });
    expect(r.lostReasons).toEqual([{ reason: 'Price', leads: 1 }]);
    expect(r.funnel.find((f: { name: string }) => f.name === 'Qualified').reached).toBe(1);
    expect(r.bySource.map((s: { key: string }) => s.key).sort()).toEqual(['referral', 'website']);
  });
});
