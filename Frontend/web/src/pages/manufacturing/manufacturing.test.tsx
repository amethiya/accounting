import type { RecipeDetail, WorkOrderDetail } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RecipePage } from './RecipePage.js';
import { RecipesPage } from './RecipesPage.js';
import { WorkOrderPage } from './WorkOrderPage.js';
import { onePage, refusal, renderModulePage, testItem } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const material = (n: number, name: string, over = {}) => ({ item: { id: id(n), name }, unit: 'NOS', planned: '16', used: '0', onHand: '20', short: '0', recipeId: null, ...over });
const order: WorkOrderDetail = {
  id: id(1), code: 'WO-00001', item: { id: id(5), name: 'Table' }, unit: 'NOS', quantity: '4', made: '1', status: 'in_progress', dueOn: null, late: false, version: 3, recipeId: id(6), scrapped: '1', fromGodownId: null, toGodownId: null,
  notes: null, cancelReason: null, plannedExtraCost: '34.00', cost: { planned: '400.00', materials: '100.00', extra: '17.00', inProgress: '50.00', perUnit: '88.00' },
  materials: [material(10, 'Leg', { used: '10', short: '3', recipeId: id(7) }), material(11, 'Wood')],
  moves: [
    { id: id(31), kind: 'finish', date: '2026-06-12', note: null, scrapped: '1', extraCost: '17.00', latest: true, lines: [{ item: { id: id(5), name: 'Table' }, unit: 'NOS', quantity: '1', unitCost: '88.00' }] },
    { id: id(30), kind: 'issue', date: '2026-06-10', note: null, scrapped: '0', extraCost: '0.00', latest: false, lines: [{ item: { id: id(10), name: 'Leg' }, unit: 'NOS', quantity: '10', unitCost: '7.00' }] },
  ],
};
const at = { path: `/manufacturing/orders/${id(1)}`, route: '/manufacturing/orders/:id' };
const all = ['manufacturing.view', 'manufacturing.create', 'manufacturing.edit', 'manufacturing.delete', 'accounting.view'];
const detail = { [`GET /manufacturing/orders/${id(1)}`]: order };
const today = new Date().toISOString().slice(0, 10);
afterEach(() => vi.unstubAllGlobals());

describe('a work order', () => {
  it('shows cost and shortages, and lets only the newest step be undone', async () => {
    await renderModulePage(<WorkOrderPage />, { ...at, permissions: all, api: detail });
    expect(await screen.findByText('1 of 4 made NOS')).toBeInTheDocument();
    expect(screen.getByText('₹88.00')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Make this' })).toHaveAttribute('href', `/manufacturing/recipes/${id(7)}`);
    expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(1);
  });

  it('starts taking materials from what is still needed', async () => {
    const view = await renderModulePage(<WorkOrderPage />, { ...at, permissions: all, api: { ...detail, [`POST /manufacturing/orders/${id(1)}/materials`]: order } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Take materials' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Take materials' }));
    await waitFor(() => expect(view.sent()[0]?.body).toMatchObject({ kind: 'issue', lines: [{ itemId: id(10), quantity: '6' }, { itemId: id(11), quantity: '16' }] }));
  });

  it('finishes what is left by default, and asks for the scrap only when some is kept', async () => {
    const view = await renderModulePage(<WorkOrderPage />, { ...at, permissions: all, api: { ...detail, [`POST /manufacturing/orders/${id(1)}/finish`]: () => refusal(409, 'CONFLICT', 'MODULE_STATE_INVALID') } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Finish goods' }));
    const form = within(await screen.findByRole('dialog'));
    await user.click(form.getByRole('checkbox', { name: /scrap is worth keeping/ }));
    await user.click(form.getByRole('button', { name: 'Finish goods' }));
    expect(view.sent()).toHaveLength(0);
    await user.click(form.getByRole('checkbox', { name: /scrap is worth keeping/ }));
    await user.click(form.getByRole('button', { name: 'Finish goods' }));
    await waitFor(() => expect(view.sent()[0]?.body).toMatchObject({ quantity: '2', scrapped: '0', extraCost: '34.00', takeMaterials: true, last: false, byproduct: null }));
    expect(String((view.sent()[0]?.body as { date: string }).date) <= `${today}T`).toBe(true);
    expect(await form.findByRole('alert')).toBeInTheDocument();
  });

  it('hides cost and does not send any for a person who may not see it', async () => {
    const view = await renderModulePage(<WorkOrderPage />, {
      ...at,
      permissions: ['manufacturing.view', 'manufacturing.edit'],
      api: { [`GET /manufacturing/orders/${id(1)}`]: { ...order, cost: null, plannedExtraCost: null, moves: [] }, [`POST /manufacturing/orders/${id(1)}/finish`]: order },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Finish goods' }));
    expect(screen.queryByText('Expected cost')).not.toBeInTheDocument();
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Finish goods' }));
    await waitFor(() => expect(view.sent()).toHaveLength(1));
    expect(view.sent()[0]?.body).not.toHaveProperty('extraCost');
  });
});

describe('recipes', () => {
  it('saves materials with their waste and shows which item would loop', async () => {
    const view = await renderModulePage(<RecipesPage />, {
      permissions: all,
      api: { 'GET /manufacturing/recipes': onePage([]), 'GET /masters/items': onePage([testItem(id(5), 'Table'), testItem(id(10), 'Leg')]), 'POST /manufacturing/recipes': () => refusal(409, 'CONFLICT', 'RECIPE_LOOP', { params: { item: 'Leg' } }) },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add recipe' }));
    const form = within(await screen.findByRole('dialog'));
    await user.click(form.getByRole('combobox', { name: /^What is made/ }));
    await user.click(await screen.findByRole('option', { name: /Table/ }));
    await user.click(form.getByRole('combobox', { name: 'Item 1' }));
    await user.click(await screen.findByRole('option', { name: /Leg/ }));
    await user.type(form.getByRole('textbox', { name: 'Waste (%) 1' }), '10');
    await user.click(form.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/Leg would end up being made from itself/)).toBeInTheDocument();
    expect(view.sent()[0]?.body).toMatchObject({ itemId: id(5), makes: '1', lines: [{ itemId: id(10), quantity: '1', wastePercent: '10' }] });
  });

  it('warns when a material has no price', async () => {
    const recipe: RecipeDetail = {
      id: id(6), item: { id: id(5), name: 'Table' }, unit: 'NOS', makes: '1', materials: 1, active: true, unitCost: '20.00', version: 1, extraCost: '20.00', notes: null, costMissing: true,
      lines: [{ id: id(40), item: { id: id(10), name: 'Leg' }, unit: 'NOS', quantity: '4', wastePercent: '0', recipeId: null, unitCost: '0.00', cost: '0.00' }],
    };
    await renderModulePage(<RecipePage />, { path: `/manufacturing/recipes/${id(6)}`, route: '/manufacturing/recipes/:id', permissions: all, api: { [`GET /manufacturing/recipes/${id(6)}`]: recipe } });
    expect(await screen.findByText(/have no price yet/)).toBeInTheDocument();
  });
});
