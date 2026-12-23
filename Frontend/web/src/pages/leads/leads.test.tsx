import type { LeadBoard, LeadDetail, LeadStageView } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LeadBoardPage } from './LeadBoardPage.js';
import { LeadPage } from './LeadPage.js';
import { renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const stage = (n: number, name: string, kind: LeadStageView['kind'] = 'open'): LeadStageView => ({ id: id(n), name, kind, position: n, active: true, leadCount: 0, version: 1 });
const stages = [stage(1, 'New'), stage(2, 'Contacted'), stage(3, 'Won', 'won'), stage(4, 'Lost', 'lost')];
const lead: LeadDetail = {
  id: id(10), code: 'LD-00001', name: 'Asha Traders', contactName: 'Asha', phone: '98', source: 'referral', stage: { id: id(1), name: 'New', kind: 'open' }, owner: null, expectedValue: '25000.00', expectedOn: null,
  nextFollowUp: null, createdAt: '2026-01-01T00:00:00.000Z', version: 3, email: null, city: null, notes: null, lostReason: null, customer: null, quotationId: null, stageHistory: [], activities: [],
  items: [{ item: { id: id(20), name: 'Desk', code: null, unit: 'NOS' }, quantity: '2', rate: '500' }],
};
const board: LeadBoard = { columns: stages.slice(0, 2).map((s, i) => ({ stage: s, value: '0.00', leads: i === 0 ? [lead] : [] })) };
const at = { path: `/leads/list/${id(10)}`, route: '/leads/list/:id' };
const api = { [`GET /crm/leads/${id(10)}`]: lead, 'GET /crm/stages': { data: stages }, [`POST /crm/leads/${id(10)}/stage`]: lead, [`POST /crm/leads/${id(10)}/convert`]: lead };
afterEach(() => vi.unstubAllGlobals());

describe('lead board', () => {
  it('moves a card with its box', async () => {
    const page = await renderModulePage(<LeadBoardPage />, { permissions: ['crm.view', 'crm.edit'], api: { 'GET /crm/board': board, [`POST /crm/leads/${id(10)}/stage`]: lead } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('combobox', { name: 'Move Asha Traders to' }));
    await user.click(await screen.findByRole('option', { name: 'Contacted' }));
    await waitFor(() => expect(page.sent()[0]?.body).toEqual({ stageId: id(2), lostReason: null, version: 3 }));
  });
  it('gives a viewer no Move box', async () => {
    await renderModulePage(<LeadBoardPage />, { permissions: ['crm.view'], api: { 'GET /crm/board': board } });
    await screen.findByText('Asha Traders');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });
});

describe('one lead', () => {
  it('asks why before marking it lost', async () => {
    const page = await renderModulePage(<LeadPage />, { ...at, permissions: ['crm.view', 'crm.edit'], api });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Change stage' }));
    const form = within(await screen.findByRole('dialog'));
    expect(form.queryByLabelText(/^Why was it lost/)).not.toBeInTheDocument();
    await user.click(form.getByRole('combobox', { name: /^Stage/ }));
    await user.click(await screen.findByRole('option', { name: 'Lost' }));
    await user.type(form.getByLabelText(/^Why was it lost/), 'Price');
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(page.sent()[0]?.body).toEqual({ stageId: id(4), lostReason: 'Price', version: 3 }));
  });

  it('fills the state from the GSTIN and starts a quotation', async () => {
    const page = await renderModulePage(<LeadPage />, { ...at, permissions: ['crm.view', 'crm.edit', 'sales.create'], api });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Won: make customer' }));
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByLabelText(/^GSTIN/), '27AAPFU0939F1ZV');
    await user.click(form.getByRole('button', { name: 'Won: make customer' }));
    await waitFor(() => expect(page.sent()).toHaveLength(1));
    expect(page.sent()[0]!.body).toEqual({ customerId: null, stateCode: '27', gstin: '27AAPFU0939F1ZV', quotation: true, version: 3 });
  });
});
